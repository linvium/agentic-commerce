import {
  ApiError,
  type CustomerMergeField,
  type CustomerMergeMoved,
  type CustomerMergeResult,
  type customerMerge,
} from '@commerce/contracts';
import { and, db, eq, inArray, schema, sql } from '@commerce/db';
import {
  diffFields,
  emit,
  environmentOf,
  invalid,
  notFound,
  writeAudit,
} from '../../attributes/support.js';
import type { OperationContext, OperationHandler } from '../../gateway/handlers.js';
import { CUSTOMER_CHANGE_FIELDS, withinMetadataLimits } from '../customer.handlers.js';
import { OPEN_REQUEST_STATUSES } from '../deletion.js';
import { refreshMemberships } from '../groups.js';
import { actorColumns, assertEditable, findCustomer, recordTimeline } from '../lookup.js';
import type { CustomerDependencies } from '../ports.js';
import { cus, customerSnapshot, presentCustomers } from '../present.js';
import { touched, type CustomerMove, type MergeWarning } from '../privacy/personal-data.js';
import { recomputeStats } from '../stats.js';
import { mergedSourcesOf } from './merged-sources.js';

// F14 §8.18 (slice F14.9): merging two customers, in one transaction.

type CustomerRow = schema.CustomerRow;
type Json = Record<string, unknown>;
type Input = Parameters<OperationHandler<typeof customerMerge>>[0];

const MAX_TAGS = 50;

/** Ends the savepoint of a dry run, carrying its answer out. */
class DryRun extends Error {
  constructor(readonly result: CustomerMergeResult) {
    super('dry run');
  }
}

const refused = (reason: string) =>
  new ApiError({ code: 'STATE_TRANSITION', details: { reason, to: 'merged' } });

/** What the target's row becomes: its own values, blanks and chosen fields from the source. */
function mergedProfile(
  source: CustomerRow,
  target: CustomerRow,
  overrides: Partial<Record<CustomerMergeField, 'source'>>,
): { changes: Partial<CustomerRow>; warnings: MergeWarning[] } {
  const warnings: MergeWarning[] = [];
  const takes = (field: CustomerMergeField) =>
    source[field] !== null && (target[field] === null || overrides[field] === 'source');
  const take = <F extends keyof CustomerRow>(field: CustomerMergeField, ...columns: F[]) =>
    takes(field) ? Object.fromEntries(columns.map((column) => [column, source[column]])) : {};
  const tags = [...new Set([...target.tags, ...source.tags])];
  if (tags.length > MAX_TAGS) {
    warnings.push({ code: 'tags_dropped', count: tags.length - MAX_TAGS, detail: null });
  }
  let metadata: Json = { ...source.metadata, ...target.metadata };
  if (!withinMetadataLimits(metadata)) {
    metadata = target.metadata;
    warnings.push({ code: 'metadata_dropped', count: 1, detail: null });
  }
  const earlier = (row: CustomerRow) => {
    const list = row.private_metadata['_merged_emails'];
    return Array.isArray(list) ? (list as unknown[]).map(String) : [];
  };
  const emails = [...new Set([...earlier(target), ...earlier(source), source.email])];
  return {
    changes: {
      ...take('first_name', 'first_name'),
      ...take('last_name', 'last_name'),
      ...take('phone', 'phone', 'is_phone_confirmed'),
      ...take('locale', 'locale'),
      ...take('birth_date', 'birth_date'),
      ...take('gender', 'gender'),
      ...take('company_name', 'company_name'),
      ...take('vat_id', 'vat_id', 'vat_id_status', 'vat_id_validated_at'),
      ...take('note', 'note'),
      ...take('external_reference', 'external_reference'),
      customer_type_id: target.customer_type_id ?? source.customer_type_id,
      signup_channel_id: target.signup_channel_id ?? source.signup_channel_id,
      last_login_at:
        source.last_login_at &&
        (!target.last_login_at || source.last_login_at > target.last_login_at)
          ? source.last_login_at
          : target.last_login_at,
      tags: tags.slice(0, MAX_TAGS),
      metadata,
      private_metadata: {
        ...source.private_metadata,
        ...target.private_metadata,
        _merged_emails: emails,
      },
    },
    warnings,
  };
}

async function hasOpenRequest(ids: string[]): Promise<boolean> {
  const [open] = await db
    .select({ id: schema.gdprRequest.id })
    .from(schema.gdprRequest)
    .where(
      and(
        inArray(schema.gdprRequest.customer_id, ids),
        inArray(schema.gdprRequest.status, [...OPEN_REQUEST_STATUSES]),
      ),
    )
    .limit(1);
  return open !== undefined;
}

export function mergeHandlers(deps: CustomerDependencies) {
  async function update(
    id: string,
    changes: Partial<CustomerRow>,
    context: OperationContext,
  ): Promise<CustomerRow> {
    const [row] = await db
      .update(schema.customer)
      .set({ ...changes, version: sql`${schema.customer.version} + 1`, ...actorColumns(context) })
      .where(eq(schema.customer.id, id))
      .returning();
    if (!row) throw notFound();
    return row;
  }

  async function run(input: Input, context: OperationContext): Promise<CustomerMergeResult> {
    const environment = environmentOf(context);
    const dryRun = input.dry_run === true;
    const ids = {
      source: (await findCustomer(environment.id, input.source_id, { field: 'source_id' })).id,
      target: (await findCustomer(environment.id, input.target_id, { field: 'target_id' })).id,
    };
    if (ids.source === ids.target) throw invalid('source_id', 'same_customer');
    // One order for everybody: two merges of the same pair cannot block each other.
    const locked = new Map<string, CustomerRow>();
    for (const id of [ids.source, ids.target].sort()) {
      locked.set(id, await findCustomer(environment.id, cus(id), { lock: true }));
    }
    const source = locked.get(ids.source) as CustomerRow;
    const target = locked.get(ids.target) as CustomerRow;
    assertEditable(source);
    assertEditable(target);
    if (target.is_guest_profile && !source.is_guest_profile) throw refused('target_is_guest');
    if (await hasOpenRequest([source.id, target.id])) throw refused('data_request_open');
    if (!dryRun && input.confirm_text?.trim().toLowerCase() !== target.email.toLowerCase()) {
      throw invalid('confirm_text', 'confirm_text_mismatch');
    }

    const now = deps.now();
    const earlierSources = mergedSourcesOf(source.id);
    // First the source: it gives up its external reference, which the target may take.
    const closed = await update(
      source.id,
      {
        status: 'merged',
        merged_into_customer_id: target.id,
        deleted_at: now,
        external_reference: null,
      },
      context,
    );
    await touched(sql`
      update customer set merged_into_customer_id = ${target.id}::uuid
      where status = 'merged' and id in ${earlierSources}`);
    const { changes, warnings } = mergedProfile(source, target, input.field_overrides ?? {});
    const updated = await update(target.id, changes, context);

    const move: CustomerMove = {
      sourceId: source.id,
      targetId: target.id,
      target: { email: updated.email, phone: updated.phone },
      sourcePhone: source.phone,
    };
    const moved: Partial<Record<CustomerMergeMoved, number>> = {};
    for (const section of deps.personalData) {
      const outcome = await section.merge(move, { context, audit: deps.audit, now, dryRun });
      for (const [key, count] of Object.entries(outcome.moved) as [CustomerMergeMoved, number][]) {
        if (count > 0) moved[key] = (moved[key] ?? 0) + count;
      }
      warnings.push(...(outcome.warnings ?? []));
    }

    const reason = input.reason ? { reason: input.reason } : {};
    await recordTimeline(environment.id, source.id, 'merged_into', context, {
      relatedCustomerId: target.id,
      data: reason,
    });
    await recordTimeline(environment.id, target.id, 'merged_from', context, {
      relatedCustomerId: source.id,
      data: { moved, ...reason },
    });
    const diff = diffFields(target, updated, CUSTOMER_CHANGE_FIELDS);
    await emit(context, 'customer.merged', target.id, {
      source_customer_id: cus(source.id),
      target_customer_id: cus(target.id),
      moved,
    });
    await emit(context, 'customer.updated', target.id, await customerSnapshot(updated), diff);
    const { row } = await recomputeStats(deps, context, target.id);
    await refreshMemberships(context, [target.id], now);
    await writeAudit(deps.audit, context, {
      operation: 'customer.merge',
      action: 'delete',
      resource: { type: 'customer', id: source.id, display: source.email },
      before: source,
      after: closed,
      context: { merged_into: cus(target.id), ...reason },
    });
    await writeAudit(deps.audit, context, {
      operation: 'customer.merge',
      action: 'update',
      resource: { type: 'customer', id: target.id, display: target.email },
      before: target,
      after: row,
      context: { merged_from: cus(source.id), moved, ...reason },
    });
    const [presented] = await presentCustomers([row]);
    if (!presented) throw notFound();
    return { target: presented, moved, warnings, dry_run: dryRun };
  }

  return {
    merge: (async (input, context) => {
      if (input.dry_run !== true) return run(input, context);
      // The same code, rolled back: what it shows is what a merge does.
      try {
        return await db.transaction(async (): Promise<CustomerMergeResult> => {
          throw new DryRun(await run(input, context));
        });
      } catch (error) {
        if (error instanceof DryRun) return error.result;
        throw error;
      }
    }) satisfies OperationHandler<typeof customerMerge>,
  };
}
