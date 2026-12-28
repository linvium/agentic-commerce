import {
  apiKeyGet,
  ApiError,
  decodePublicId,
  encodePublicId,
  FILTER_OPS,
  integrationConnectionGet,
  resolveList,
  type erpSyncBindingCreate,
  type erpSyncBindingDelete,
  type erpSyncBindingList,
  type erpSyncRunGet,
  type erpSyncRunList,
  type ListSpec,
} from '@commerce/contracts';
import { and, db, eq, schema, sql } from '@commerce/db';
import { predicateToSql, type FilterColumns } from '../attributes/sql-filter.js';
import { environmentOf, invalid, notFound, writeAudit } from '../attributes/support.js';
import type { OperationContext, OperationHandler } from '../gateway/handlers.js';
import { invoke } from '../gateway/invoke.js';
import { buildPage, keysetWhere, orderBy, type SortColumns } from '../lists/index.js';
import type { ErpSyncRuntime } from './ports.js';

// F24 addendum §7: key bindings and the run log, for staff.

const BINDING_SPEC: ListSpec = {
  filters: {},
  sortable: ['created_at'],
  defaultSort: [{ field: 'created_at', direction: 'desc' }],
};
const RUN_SPEC: ListSpec = {
  filters: {
    connection_id: FILTER_OPS.comparable,
    dataset: FILTER_OPS.comparable,
    direction: FILTER_OPS.comparable,
  },
  sortable: ['created_at'],
  defaultSort: [{ field: 'created_at', direction: 'desc' }],
};
const SORT: SortColumns = { id: sql`id`, created_at: sql`created_at` };
const BINDING_FILTERS: FilterColumns = {
  id: { expr: sql`id`, type: 'uuid', prefix: 'esb' },
  created_at: { expr: sql`created_at`, type: 'timestamp' },
  updated_at: { expr: sql`updated_at`, type: 'timestamp' },
};
const RUN_FILTERS: FilterColumns = {
  id: { expr: sql`id`, type: 'uuid', prefix: 'esr' },
  created_at: { expr: sql`created_at`, type: 'timestamp' },
  updated_at: { expr: sql`updated_at`, type: 'timestamp' },
  connection_id: { expr: sql`connection_id`, type: 'uuid', prefix: 'con' },
  dataset: { expr: sql`dataset`, type: 'text' },
  direction: { expr: sql`direction`, type: 'text' },
};

const date = (value: Date | string) => new Date(value).toISOString();

function presentBinding(row: schema.ErpSyncBindingRow) {
  return {
    id: encodePublicId('esb', row.id),
    connection_id: encodePublicId('con', row.connection_id),
    api_key_id: encodePublicId('key', row.api_key_id),
    note: row.note,
    version: row.version,
    created_at: date(row.created_at),
    updated_at: date(row.updated_at),
  };
}

function presentRun(row: schema.ErpSyncRunRow) {
  return {
    id: encodePublicId('esr', row.id),
    connection_id: encodePublicId('con', row.connection_id),
    profile: row.profile,
    direction: row.direction,
    dataset: row.dataset,
    as_of: row.as_of === null ? null : date(row.as_of),
    received: row.received,
    applied: row.applied,
    unchanged: row.unchanged,
    rejected: row.rejected,
    duration_ms: row.duration_ms,
    request_id: row.request_id,
    created_at: date(row.created_at),
  };
}

function connectionUuid(ref: string): string {
  const id = decodePublicId('con', ref);
  if (!id) throw notFound('connection_id');
  return id;
}

export function bindingHandlers(runtime: ErpSyncRuntime) {
  /** The owner's record, or `onMissing` when there is none. */
  async function owned<T>(read: () => Promise<T>, onMissing: ApiError): Promise<T> {
    try {
      return await read();
    } catch (error) {
      if (error instanceof ApiError && error.items[0]?.code === 'NOT_FOUND') throw onMissing;
      throw error;
    }
  }

  const bindingList = (async (input, context) => {
    const environment = environmentOf(context);
    const connection =
      input.connection_id === undefined ? null : connectionUuid(input.connection_id);
    const list = resolveList(input, BINDING_SPEC);
    const cursorQuery = {
      op: 'erp_sync_binding.list',
      filter: input.filter ?? null,
      search: list.search,
      sort: list.sort,
      connection,
    };
    const after = list.after ? context.cursors.verify(list.after, cursorQuery) : undefined;
    const base = sql.join(
      [
        sql`environment_id = ${environment.id}`,
        connection === null ? sql`true` : sql`connection_id = ${connection}`,
        predicateToSql(list.filter, BINDING_FILTERS),
      ],
      sql` and `,
    );
    const found = await db.execute<schema.ErpSyncBindingRow>(sql`
      select * from erp_sync_binding
      where ${base} and ${after ? keysetWhere(list.sort, after, SORT) : sql`true`}
      order by ${orderBy(list.sort, SORT)}
      limit ${list.first + 1}`);
    const page = buildPage(found.rows, list, cursorQuery, context.cursors);
    let total: number | undefined;
    if (list.includeTotal) {
      const counted = await db.execute<{ n: number }>(
        sql`select count(*)::int as n from erp_sync_binding where ${base}`,
      );
      total = counted.rows[0]?.n ?? 0;
    }
    return {
      items: page.items.map(presentBinding),
      page_info: page.page_info,
      ...(total === undefined ? {} : { total_count: total }),
    };
  }) satisfies OperationHandler<typeof erpSyncBindingList>;

  const bindingCreate = (async (input, context: OperationContext) => {
    const environment = environmentOf(context);
    // BR-ES-01: only a connection of an ERP.
    const connectionId = connectionUuid(input.connection_id);
    const connection = await owned(
      () =>
        invoke(runtime.handlers, integrationConnectionGet, { id: input.connection_id }, context),
      notFound('connection_id'),
    );
    if (connection.deleted_at !== null) throw notFound('connection_id');
    if (connection.category !== 'erp') throw invalid('connection_id', 'not_an_erp_connection');
    // BR-ES-02: a restricted or secret key of this environment.
    const refused = invalid('api_key_id', 'not_a_server_key_of_this_environment');
    const keyId = decodePublicId('key', input.api_key_id);
    if (!keyId) throw refused;
    const key = await owned(
      () => invoke(runtime.handlers, apiKeyGet, { id: input.api_key_id }, context),
      refused,
    );
    if (key.kind !== 'restricted' && key.kind !== 'secret') throw refused;
    // BR-ES-03: a key speaks for one connection.
    const actor = context.principal.actor;
    const [row] = await db
      .insert(schema.erpSyncBinding)
      .values({
        environment_id: environment.id,
        connection_id: connectionId,
        api_key_id: keyId,
        note: input.note ?? null,
        created_by_type: actor.type,
        created_by_id: actor.id,
      })
      .onConflictDoNothing()
      .returning();
    if (!row) throw new ApiError({ code: 'CONFLICT', field: 'api_key_id' });
    const binding = presentBinding(row);
    await writeAudit(runtime.audit, context, {
      operation: 'erp_sync_binding.create',
      action: 'create',
      resource: { type: 'erp_sync_binding', id: row.id, display: connection.name },
      after: binding,
    });
    return binding;
  }) satisfies OperationHandler<typeof erpSyncBindingCreate>;

  const bindingDelete = (async (input, context) => {
    const environment = environmentOf(context);
    const id = decodePublicId('esb', input.id);
    if (!id) throw notFound('id');
    const [row] = await db
      .delete(schema.erpSyncBinding)
      .where(
        and(
          eq(schema.erpSyncBinding.id, id),
          eq(schema.erpSyncBinding.environment_id, environment.id),
        ),
      )
      .returning();
    if (!row) throw notFound('id');
    await writeAudit(runtime.audit, context, {
      operation: 'erp_sync_binding.delete',
      action: 'delete',
      resource: { type: 'erp_sync_binding', id: row.id },
      before: presentBinding(row),
    });
    return {};
  }) satisfies OperationHandler<typeof erpSyncBindingDelete>;

  const runList = (async (input, context) => {
    const environment = environmentOf(context);
    const list = resolveList(input, RUN_SPEC);
    const cursorQuery = {
      op: 'erp_sync_run.list',
      filter: input.filter ?? null,
      search: list.search,
      sort: list.sort,
      has_rejected: input.has_rejected ?? null,
    };
    const after = list.after ? context.cursors.verify(list.after, cursorQuery) : undefined;
    const base = sql.join(
      [
        sql`environment_id = ${environment.id}`,
        input.has_rejected === undefined
          ? sql`true`
          : input.has_rejected
            ? sql`rejected > 0`
            : sql`rejected = 0`,
        predicateToSql(list.filter, RUN_FILTERS),
      ],
      sql` and `,
    );
    const found = await db.execute<schema.ErpSyncRunRow>(sql`
      select * from erp_sync_run
      where ${base} and ${after ? keysetWhere(list.sort, after, SORT) : sql`true`}
      order by ${orderBy(list.sort, SORT)}
      limit ${list.first + 1}`);
    const page = buildPage(found.rows, list, cursorQuery, context.cursors);
    let total: number | undefined;
    if (list.includeTotal) {
      const counted = await db.execute<{ n: number }>(
        sql`select count(*)::int as n from erp_sync_run where ${base}`,
      );
      total = counted.rows[0]?.n ?? 0;
    }
    return {
      items: page.items.map(presentRun),
      page_info: page.page_info,
      ...(total === undefined ? {} : { total_count: total }),
    };
  }) satisfies OperationHandler<typeof erpSyncRunList>;

  const runGet = (async (input, context) => {
    const environment = environmentOf(context);
    const id = decodePublicId('esr', input.id);
    if (!id) throw notFound('id');
    const [row] = await db
      .select()
      .from(schema.erpSyncRun)
      .where(
        and(eq(schema.erpSyncRun.id, id), eq(schema.erpSyncRun.environment_id, environment.id)),
      )
      .limit(1);
    if (!row) throw notFound('id');
    return { ...presentRun(row), rejected_sample: row.rejected_sample };
  }) satisfies OperationHandler<typeof erpSyncRunGet>;

  return { bindingList, bindingCreate, bindingDelete, runList, runGet };
}
