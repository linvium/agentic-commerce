import { encodePublicId } from '@commerce/contracts';
import { db, schema } from '@commerce/db';
import { environmentOf } from '../attributes/support.js';
import type { OperationContext } from '../gateway/handlers.js';

export type RunCounts = {
  connectionId: string;
  profile: string;
  direction: schema.ErpSyncRunRow['direction'];
  dataset: string;
  asOf: Date | null;
  received: number;
  applied: number;
  unchanged: number;
  rejected: schema.ErpSyncRejection[];
  durationMs: number;
};

const SAMPLE = 100;

/** §5.2: one row per push, and per order pull that returned or refused something. */
export async function writeRun(context: OperationContext, run: RunCounts): Promise<string> {
  const environment = environmentOf(context);
  const actor = context.principal.actor;
  const [row] = await db
    .insert(schema.erpSyncRun)
    .values({
      environment_id: environment.id,
      connection_id: run.connectionId,
      profile: run.profile,
      direction: run.direction,
      dataset: run.dataset,
      as_of: run.asOf,
      received: run.received,
      applied: run.applied,
      unchanged: run.unchanged,
      rejected: run.rejected.length,
      rejected_sample: run.rejected.slice(0, SAMPLE),
      duration_ms: run.durationMs,
      request_id: context.requestId,
      created_by_type: actor.type,
      created_by_id: actor.id,
    })
    .returning({ id: schema.erpSyncRun.id });
  if (!row) throw new Error('The ERP sync run was not written.');
  return encodePublicId('esr', row.id);
}
