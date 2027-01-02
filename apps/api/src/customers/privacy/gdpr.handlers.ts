import {
  ApiError,
  customerError,
  decodePublicId,
  encodePublicId,
  resolveList,
  type customerGdprExportDownload,
  type customerGdprExportGet,
  type customerGdprExportRequest,
  type customerGdprRequestConfirm,
  type customerGdprRequestCreate,
  type gdprRequestCancel,
  type gdprRequestCreate,
  type gdprRequestDownloadUrl,
  type gdprRequestGet,
  type gdprRequestList,
  type gdprRequestReject,
  type gdprRequestRetry,
  type ListSpec,
  type StorefrontDataExport,
} from '@commerce/contracts';
import { generateToken, hashToken } from '@commerce/auth';
import { and, db, desc, eq, inArray, newId, schema, sql } from '@commerce/db';
import { predicateToSql, type FilterColumns } from '../../attributes/sql-filter.js';
import { emit, environmentOf, notFound, writeAudit } from '../../attributes/support.js';
import type {
  OperationContext,
  OperationHandler,
  OperationHandlers,
} from '../../gateway/handlers.js';
import { buildPage, keysetWhere, orderBy, type SortColumns } from '../../lists/index.js';
import { loadAccountSettings } from '../account-settings.js';
import {
  DAY_MS,
  deleteCustomer,
  gdr,
  insertRequest,
  openErasure,
  openErasureOf,
  OPEN_REQUEST_STATUSES,
} from '../deletion.js';
import { actorColumns, findCustomer } from '../lookup.js';
import { pathLink } from '../one-time-tokens.js';
import type { CustomerDependencies } from '../ports.js';
import { cus, iso } from '../present.js';
import { normalizeEmail } from '../rules.js';
import {
  asCustomer,
  assertRedirect,
  channelOrFail,
  consumeLimits,
  customerById,
  liveCustomerByEmail,
  mailBuckets,
} from '../shopper-accounts.js';
import { signExportFile } from './export-file.js';
import {
  isDownloadable,
  openExport,
  presentRequest,
  subjectOf,
  updateRequest,
  type RequestRow,
} from './requests.js';

// F14 §9.3, §9.6 data requests (slice F14.10). Staff ask for and follow them, the shopper asks for
// their own export; `gdpr.job.ts` runs them.

const LINK_TTL_S = 5 * 60;
/** §7.4: how long the emailed link of a request made without signing in works. */
const VERIFICATION_TTL_MS = 72 * 3_600_000;

const LIST_SPEC: ListSpec = {
  filters: {
    type: ['eq', 'in'],
    status: ['eq', 'in'],
    source: ['eq', 'in'],
    customer_id: ['eq', 'in'],
    scheduled_for: ['gt', 'gte', 'lt', 'lte', 'between'],
    completed_at: ['gt', 'gte', 'lt', 'lte', 'between'],
  },
  sortable: ['created_at', 'scheduled_for', 'completed_at'],
  defaultSort: [{ field: 'created_at', direction: 'desc' }],
};
const SORT_COLUMNS: SortColumns = {
  id: sql`id`,
  created_at: sql`created_at`,
  scheduled_for: sql`scheduled_for`,
  completed_at: sql`completed_at`,
};
const FILTER_COLUMNS: FilterColumns = {
  id: { expr: sql`id`, type: 'uuid', prefix: 'gdr' },
  external_reference: { expr: sql`null::text`, type: 'text' },
  created_at: { expr: sql`created_at`, type: 'timestamp' },
  updated_at: { expr: sql`updated_at`, type: 'timestamp' },
  type: { expr: sql`type`, type: 'text' },
  status: { expr: sql`status`, type: 'text' },
  source: { expr: sql`source`, type: 'text' },
  customer_id: { expr: sql`customer_id`, type: 'uuid', prefix: 'cus' },
  scheduled_for: { expr: sql`scheduled_for`, type: 'timestamp' },
  completed_at: { expr: sql`completed_at`, type: 'timestamp' },
};

const escapeLike = (text: string) => text.replaceAll(/[%_\\]/g, '\\$&');

function assertPermission(context: OperationContext, permission: string): void {
  if (!context.principal.permissions.has(permission)) {
    throw new ApiError({ code: 'PERMISSION_DENIED', details: { required: [permission] } });
  }
}

const wrongState = (row: RequestRow, to: string) =>
  new ApiError({ code: 'STATE_TRANSITION', details: { from: row.status, to } });

export function gdprHandlers(deps: CustomerDependencies, handlers: OperationHandlers) {
  async function find(ref: string, options: { lock?: boolean } = {}): Promise<RequestRow> {
    const id = decodePublicId('gdr', ref);
    if (id === undefined) throw notFound('id');
    const query = db
      .select()
      .from(schema.gdprRequest)
      .where(eq(schema.gdprRequest.id, id))
      .limit(1);
    const [row] = await (options.lock ? query.for('update') : query);
    if (!row) throw notFound('id');
    return row;
  }

  const audit = (
    context: OperationContext,
    operation: string,
    row: RequestRow,
    before: Record<string, unknown> | null,
    after: Record<string, unknown>,
  ) =>
    writeAudit(deps.audit, context, {
      operation,
      action: before === null ? 'create' : 'update',
      resource: { type: 'gdpr_request', id: row.id, display: gdr(row.id) },
      before,
      after,
    });

  /** The customer a request is about, or the email of a guest without one. */
  async function personOf(
    context: OperationContext,
    input: { customer_id?: string | undefined; subject_email?: string | undefined },
  ): Promise<{ customer: schema.CustomerRow | null; email: string }> {
    const environment = environmentOf(context);
    if (input.customer_id !== undefined) {
      const customer = await findCustomer(environment.id, input.customer_id, {
        lock: true,
        field: 'customer_id',
      });
      return { customer, email: customer.email };
    }
    if (input.subject_email === undefined) {
      throw new ApiError({ code: 'REQUIRED', field: 'customer_id' });
    }
    const email = normalizeEmail(input.subject_email, 'subject_email');
    return { customer: (await liveCustomerByEmail(email)) ?? null, email };
  }

  /** The requests of a customer, or of an email without one. */
  const requestsOf = (type: 'export' | 'erasure', customerId: string | null, email: string) =>
    and(
      eq(schema.gdprRequest.type, type),
      customerId === null
        ? sql`${schema.gdprRequest.customer_id} is null and ${schema.gdprRequest.subject_email} = ${email}::citext`
        : eq(schema.gdprRequest.customer_id, customerId),
    );

  async function openRequest(
    type: 'export' | 'erasure',
    customerId: string | null,
    email: string,
  ): Promise<RequestRow | undefined> {
    const [open] = await db
      .select()
      .from(schema.gdprRequest)
      .where(
        and(
          requestsOf(type, customerId, email),
          inArray(schema.gdprRequest.status, [...OPEN_REQUEST_STATUSES]),
        ),
      )
      .limit(1);
    return open;
  }

  async function assertNoneOpen(
    type: 'export' | 'erasure',
    customerId: string | null,
    email: string,
  ): Promise<void> {
    const open = await openRequest(type, customerId, email);
    if (open) {
      throw new ApiError({
        code: 'STATE_TRANSITION',
        details: { reason: 'already_requested', request_id: gdr(open.id) },
      });
    }
  }

  async function assertNoOpenOrders(customerId: string | null, email: string): Promise<void> {
    const subject = await subjectOf({ customer_id: customerId, subject_email: email });
    let open = 0;
    for (const section of deps.personalData) open += (await section.openOrders?.(subject)) ?? 0;
    if (open > 0) throw customerError('ACTIVE_ORDERS', undefined, { orders_count: open });
  }

  type CreateInput = Parameters<OperationHandler<typeof gdprRequestCreate>>[0];

  async function createErasure(input: CreateInput, context: OperationContext) {
    const { customer, email } = await personOf(context, input);
    if (customer && (customer.status === 'erased' || customer.status === 'merged')) {
      throw new ApiError({
        code: 'STATE_TRANSITION',
        details: { reason: 'customer_not_erasable', from: customer.status, to: 'erased' },
      });
    }
    if (input.force !== true) await assertNoOpenOrders(customer?.id ?? null, email);
    const now = deps.now();
    const days =
      input.immediate === true
        ? 0
        : (await loadAccountSettings(environmentOf(context).id)).account_deletion_grace_days;
    const terms = {
      scheduledFor: new Date(now.getTime() + days * DAY_MS),
      note: input.legal_basis_note,
      options: {
        ...(input.force === true ? { force: true } : {}),
        ...(input.erase_review_content === true ? { erase_review_content: true } : {}),
      },
    };
    if (customer === null) {
      await assertNoneOpen('erasure', null, email);
      // By email alone: no account to delete and no customer events.
      return insertRequest(context, {
        type: 'erasure',
        status: 'scheduled',
        customer_id: null,
        subject_email: email,
        legal_basis_note: terms.note,
        scheduled_for: terms.scheduledFor,
        options: terms.options,
      });
    }
    if (customer.status !== 'deleted') {
      const { request } = await deleteCustomer(deps.audit, context, customer, {
        ...terms,
        operation: 'customer.delete',
        now,
        auditContext: { reason: 'gdpr_request.create', erase_after_days: days },
      });
      return request;
    }
    const open = await openErasureOf(customer.id);
    if (!open) {
      const request = await openErasure(context, customer, terms);
      await setErasureDate(customer.id, terms.scheduledFor);
      return request;
    }
    // "Erase now" on a customer whose deletion still waits.
    if (input.immediate !== true || open.status === 'processing') {
      await assertNoneOpen('erasure', customer.id, email);
    }
    await setErasureDate(customer.id, terms.scheduledFor);
    return updateRequest(
      open,
      {
        scheduled_for: terms.scheduledFor,
        legal_basis_note: terms.note,
        options: { ...open.options, ...terms.options },
      },
      context,
    );
  }

  async function setErasureDate(customerId: string, date: Date | null): Promise<void> {
    await db
      .update(schema.customer)
      .set({ erasure_scheduled_for: date, version: sql`${schema.customer.version} + 1` })
      .where(eq(schema.customer.id, customerId));
  }

  /** Cancel and reject: only before the job took the request. */
  async function close(
    ref: string,
    to: 'cancelled' | 'rejected',
    changes: Partial<typeof schema.gdprRequest.$inferInsert>,
    context: OperationContext,
    operation: string,
  ) {
    const row = await find(ref, { lock: true });
    if (row.status !== 'pending' && row.status !== 'scheduled') throw wrongState(row, to);
    const updated = await updateRequest(row, { ...changes, status: to }, context);
    if (row.type === 'erasure' && row.customer_id !== null) {
      await setErasureDate(row.customer_id, null);
    }
    await audit(context, operation, row, { status: row.status }, { status: to, ...changes });
    return presentRequest(updated, deps.now());
  }

  /** A 5-minute link, counted and audited. */
  async function download(row: RequestRow, context: OperationContext, operation: string) {
    const now = deps.now();
    if (row.type !== 'export' || row.status !== 'completed') throw wrongState(row, 'downloaded');
    if (!isDownloadable(row, now) || row.export_asset_id === null) throw customerError('EXPIRED');
    const link = await signExportFile(handlers, context, row.export_asset_id, LINK_TTL_S, now);
    await db
      .update(schema.gdprRequest)
      .set({ download_count: sql`${schema.gdprRequest.download_count} + 1` })
      .where(eq(schema.gdprRequest.id, row.id));
    await audit(
      context,
      operation,
      row,
      { download_count: row.download_count },
      { download_count: row.download_count + 1, expires_at: link.expires_at },
    );
    return link;
  }

  /** The signed-in shopper; staff viewing the account may not take the data (BR-F14-32). */
  async function shopper(context: OperationContext): Promise<schema.CustomerRow> {
    const session = context.customer;
    if (!session) throw customerError('CUSTOMER_TOKEN_INVALID');
    if (session.kind === 'impersonation') throw customerError('IMPERSONATION_FORBIDDEN');
    const row = await customerById(session.customerId);
    if (!row) throw customerError('CUSTOMER_TOKEN_INVALID');
    return row;
  }

  /** One export of their own in 24 hours. */
  function assertExportAllowed(last: RequestRow | undefined): void {
    const wait = last ? last.created_at.getTime() + DAY_MS - deps.now().getTime() : 0;
    if (wait > 0) {
      throw new ApiError({
        code: 'RATE_LIMITED',
        details: { retry_after: Math.ceil(wait / 1000) },
      });
    }
  }

  /** What a request confirmed by email starts (§7.4); the one that already waits, if any. */
  async function startConfirmed(
    asked: RequestRow,
    email: string,
    context: OperationContext,
  ): Promise<RequestRow> {
    const customer = (await liveCustomerByEmail(email)) ?? null;
    const actor = customer ? asCustomer(context, customer.id) : context;
    const open = await openRequest(asked.type, customer?.id ?? null, email);
    if (open) return open;
    const origin = {
      source: 'customer',
      locale: asked.locale,
      channel_id: asked.channel_id,
    } as const;
    let row: RequestRow;
    if (asked.type === 'export') {
      const [last] = await db
        .select()
        .from(schema.gdprRequest)
        .where(
          and(
            requestsOf('export', customer?.id ?? null, email),
            eq(schema.gdprRequest.source, 'customer'),
          ),
        )
        .orderBy(desc(schema.gdprRequest.created_at))
        .limit(1);
      assertExportAllowed(last);
      row = await openExport(actor, { customerId: customer?.id ?? null, email }, null, origin);
    } else {
      const now = deps.now();
      const { account_deletion_grace_days: days } = await loadAccountSettings(
        environmentOf(context).id,
      );
      const scheduledFor = new Date(now.getTime() + days * DAY_MS);
      row = customer
        ? (
            await deleteCustomer(deps.audit, actor, customer, {
              operation: 'customer.gdpr_request_confirm',
              now,
              scheduledFor,
              auditContext: { grace_days: days },
            })
          ).request
        : await insertRequest(context, {
            type: 'erasure',
            status: 'scheduled',
            customer_id: null,
            subject_email: email,
            legal_basis_note: null,
            scheduled_for: scheduledFor,
            options: {},
            ...origin,
          });
    }
    await audit(actor, 'customer.gdpr_request_confirm', row, null, {
      type: row.type,
      customer_id: row.customer_id === null ? null : cus(row.customer_id),
      scheduled_for: iso(row.scheduled_for),
    });
    return row;
  }

  async function latestExport(customerId: string, ownOnly: boolean) {
    const [row] = await db
      .select()
      .from(schema.gdprRequest)
      .where(
        and(
          eq(schema.gdprRequest.customer_id, customerId),
          eq(schema.gdprRequest.type, 'export'),
          ownOnly ? eq(schema.gdprRequest.source, 'customer') : sql`true`,
        ),
      )
      .orderBy(desc(schema.gdprRequest.created_at))
      .limit(1);
    return row;
  }

  const presentOwn = (row: RequestRow): StorefrontDataExport => ({
    id: gdr(row.id),
    status: row.status,
    requested_at: row.created_at.toISOString(),
    completed_at: iso(row.completed_at),
    is_downloadable: isDownloadable(row, deps.now()),
    expires_at: iso(row.export_expires_at),
  });

  return {
    list: (async (input, context) => {
      const environment = environmentOf(context);
      const list = resolveList(input, LIST_SPEC);
      const cursorQuery = {
        op: 'gdpr_request.list',
        filter: input.filter ?? null,
        search: list.search,
        sort: list.sort,
      };
      const after = list.after ? context.cursors.verify(list.after, cursorQuery) : undefined;
      const where = sql`environment_id = ${environment.id}
        and ${predicateToSql(list.filter, FILTER_COLUMNS)}
        and ${list.search ? sql`subject_email::text ilike ${`%${escapeLike(list.search)}%`}` : sql`true`}`;
      const found = await db.execute<Record<string, unknown> & { id: string }>(sql`
        select id, created_at, scheduled_for, completed_at from gdpr_request
        where ${where} and ${after ? keysetWhere(list.sort, after, SORT_COLUMNS) : sql`true`}
        order by ${orderBy(list.sort, SORT_COLUMNS)}
        limit ${list.first + 1}`);
      const page = buildPage(found.rows, list, cursorQuery, context.cursors);
      const ids = page.items.map((row) => row.id);
      const rows =
        ids.length === 0
          ? []
          : await db.select().from(schema.gdprRequest).where(inArray(schema.gdprRequest.id, ids));
      const byId = new Map(rows.map((row) => [row.id, row]));
      let total: number | undefined;
      if (list.includeTotal) {
        const counted = await db.execute<{ n: number }>(
          sql`select count(*)::int as n from gdpr_request where ${where}`,
        );
        total = counted.rows[0]?.n ?? 0;
      }
      const now = deps.now();
      return {
        items: ids.flatMap((id) => {
          const row = byId.get(id);
          return row ? [presentRequest(row, now)] : [];
        }),
        page_info: page.page_info,
        ...(total === undefined ? {} : { total_count: total }),
      };
    }) satisfies OperationHandler<typeof gdprRequestList>,

    get: (async (input) =>
      presentRequest(await find(input.id), deps.now())) satisfies OperationHandler<
      typeof gdprRequestGet
    >,

    create: (async (input, context) => {
      let row: RequestRow;
      if (input.type === 'export') {
        assertPermission(context, 'customers:export');
        const { customer, email } = await personOf(context, input);
        if (customer?.status === 'erased') {
          throw new ApiError({
            code: 'STATE_TRANSITION',
            details: { reason: 'customer_erased', from: 'erased', to: 'exported' },
          });
        }
        await assertNoneOpen('export', customer?.id ?? null, email);
        row = await openExport(
          context,
          { customerId: customer?.id ?? null, email },
          input.legal_basis_note,
        );
      } else {
        assertPermission(context, 'customers:erase');
        row = await createErasure(input, context);
      }
      await audit(context, 'gdpr_request.create', row, null, {
        type: row.type,
        customer_id: row.customer_id === null ? null : cus(row.customer_id),
        scheduled_for: iso(row.scheduled_for),
        options: row.options,
      });
      return presentRequest(row, deps.now());
    }) satisfies OperationHandler<typeof gdprRequestCreate>,

    cancel: ((input, context) =>
      close(input.id, 'cancelled', {}, context, 'gdpr_request.cancel')) satisfies OperationHandler<
      typeof gdprRequestCancel
    >,

    reject: ((input, context) =>
      close(
        input.id,
        'rejected',
        { rejection_reason: input.reason },
        context,
        'gdpr_request.reject',
      )) satisfies OperationHandler<typeof gdprRequestReject>,

    retry: (async (input, context) => {
      const row = await find(input.id, { lock: true });
      if (row.status !== 'failed') throw wrongState(row, 'processing');
      const updated = await updateRequest(
        row,
        {
          status: 'processing',
          failure_reason: null,
          started_at: deps.now(),
          sections: row.sections.filter((section) => section.status === 'completed'),
        },
        context,
      );
      await audit(
        context,
        'gdpr_request.retry',
        row,
        { status: row.status },
        { status: updated.status },
      );
      return presentRequest(updated, deps.now());
    }) satisfies OperationHandler<typeof gdprRequestRetry>,

    downloadUrl: (async (input, context) =>
      download(
        await find(input.id, { lock: true }),
        context,
        'gdpr_request.download_url',
      )) satisfies OperationHandler<typeof gdprRequestDownloadUrl>,

    exportGet: (async (_input, context) => {
      const row = await latestExport((await shopper(context)).id, false);
      return { export: row ? presentOwn(row) : null };
    }) satisfies OperationHandler<typeof customerGdprExportGet>,

    exportRequest: (async (_input, context) => {
      const customer = await shopper(context);
      assertExportAllowed(await latestExport(customer.id, true));
      await assertNoneOpen('export', customer.id, customer.email);
      const row = await openExport(
        asCustomer(context, customer.id),
        { customerId: customer.id, email: customer.email },
        null,
      );
      return presentOwn(row);
    }) satisfies OperationHandler<typeof customerGdprExportRequest>,

    exportDownload: (async (input, context) => {
      const customer = await shopper(context);
      const row = await find(input.id, { lock: true });
      if (row.customer_id !== customer.id) throw notFound('id');
      return download(row, asCustomer(context, customer.id), 'customer.gdpr_export_download');
    }) satisfies OperationHandler<typeof customerGdprExportDownload>,

    requestCreate: (async (input, context) => {
      const environment = environmentOf(context);
      const settings = await loadAccountSettings(environment.id);
      const channel = await channelOrFail(deps, input.channel, 'channel');
      assertRedirect(input.redirect_url, settings);
      // Only the language of the emails: one the shop does not have never stops a request.
      const locale =
        input.locale !== undefined && (await deps.references.isEnvironmentLocale(input.locale))
          ? input.locale
          : null;
      const email = normalizeEmail(input.email);
      await consumeLimits(deps, context, mailBuckets(context.request.ip, email));
      const token = generateToken();
      const link = {
        verification_token_hash: hashToken(token),
        verification_expires_at: new Date(deps.now().getTime() + VERIFICATION_TTL_MS),
        locale,
        channel_id: channel.id,
      };
      const [row] = await db
        .insert(schema.gdprRequest)
        .values({
          id: newId(),
          type: input.type,
          status: 'pending_verification',
          source: 'customer',
          subject_email: email,
          ...link,
          ...actorColumns(context),
        })
        .onConflictDoUpdate({
          target: [
            schema.gdprRequest.environment_id,
            schema.gdprRequest.type,
            schema.gdprRequest.subject_email,
          ],
          targetWhere: sql`${schema.gdprRequest.status} = 'pending_verification'`,
          set: {
            ...link,
            version: sql`${schema.gdprRequest.version} + 1`,
            updated_at: sql`now()`,
          },
        })
        .returning();
      if (!row) throw new ApiError({ code: 'INTERNAL' });
      const url = pathLink(channel, settings.data_request_path, token, input.redirect_url);
      await emit(context, 'gdpr_request.confirmation_requested', row.id, {
        request_id: gdr(row.id),
        type: row.type,
        email,
        locale,
        channel_id: encodePublicId('chn', channel.id),
        token,
        // The page says what is being confirmed.
        confirm_url: url === null ? null : `${url}&type=${row.type}`,
      });
      return { accepted: true as const };
    }) satisfies OperationHandler<typeof customerGdprRequestCreate>,

    requestConfirm: (async (input, context) => {
      const [asked] = await db
        .select()
        .from(schema.gdprRequest)
        .where(eq(schema.gdprRequest.verification_token_hash, hashToken(input.token)))
        .limit(1)
        .for('update');
      if (!asked?.subject_email || !asked.verification_expires_at) {
        throw customerError('INVALID_TOKEN', 'token');
      }
      if (asked.verification_expires_at <= deps.now()) {
        throw customerError('TOKEN_EXPIRED', 'token');
      }
      await db.delete(schema.gdprRequest).where(eq(schema.gdprRequest.id, asked.id));
      const row = await startConfirmed(asked, asked.subject_email, context);
      return { type: row.type, scheduled_for: iso(row.scheduled_for) };
    }) satisfies OperationHandler<typeof customerGdprRequestConfirm>,
  };
}
