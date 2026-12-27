import {
  decodePublicId,
  type ErpSyncRecordResult,
  type erpSyncInfo,
  type erpSyncPush,
} from '@commerce/contracts';
import { emit } from '../attributes/support.js';
import type { OperationContext, OperationHandler } from '../gateway/handlers.js';
import type { ApplierInput } from './appliers/applier.js';
import { applyCategories } from './appliers/categories.js';
import { applyGroupPrices, applyPrices } from './appliers/prices.js';
import { applyProducts } from './appliers/products.js';
import type { Outcome } from './appliers/run.js';
import { applyStock } from './appliers/stock.js';
import type { PushBatch } from './canonical.js';
import type { ErpSyncRuntime } from './ports.js';
import { resolveCaller } from './resolve.js';
import { writeRun } from './run-log.js';
import { parseSettings } from './settings.js';

// F24 addendum §4, §7: the calls the ERP makes.

/** §7.1: how many refused or warned records a response lists. */
const MAX_RESULTS = 1000;

function apply(batch: PushBatch, input: ApplierInput): Promise<Outcome[]> {
  switch (batch.dataset) {
    case 'categories':
      return applyCategories(batch, input);
    case 'products':
      return applyProducts(batch, input);
    case 'prices':
      return applyPrices(batch, input);
    case 'group_prices':
      return applyGroupPrices(batch, input);
    case 'stock':
      return applyStock(batch, input);
  }
}

export function erpSyncHandlers(runtime: ErpSyncRuntime) {
  const push = (async (input, context: OperationContext) => {
    const started = runtime.now().getTime();
    const target = await resolveCaller(runtime, context);
    const batch = target.profile.parsePush(input);
    const settings = parseSettings(target.connection.settings);
    const outcomes = (await apply(batch, { runtime, context, target, settings })).sort(
      (a, b) => a.index - b.index,
    );

    const results: ErpSyncRecordResult[] = [];
    const rejected = [];
    let applied = 0;
    let unchanged = 0;
    for (const outcome of outcomes) {
      const { index, key } = outcome;
      if (outcome.status === 'rejected') {
        const { code, field, details } = outcome;
        const reason = { index, key, code, ...(field === undefined ? {} : { field }) };
        rejected.push(reason);
        results.push({ ...reason, status: 'rejected', ...(details ? { details } : {}) });
        continue;
      }
      if (outcome.status === 'applied') applied += 1;
      else unchanged += 1;
      for (const code of outcome.warnings ?? []) {
        results.push({ index, key, status: 'warning', code });
      }
    }

    const counts = { received: outcomes.length, applied, unchanged };
    const runId = await writeRun(context, {
      ...counts,
      connectionId: target.id,
      profile: target.profile.key,
      direction: 'push',
      dataset: batch.dataset,
      asOf: batch.asOf,
      rejected,
      durationMs: Math.max(0, runtime.now().getTime() - started),
    });
    const summary = {
      run_id: runId,
      dataset: batch.dataset,
      ...counts,
      rejected: rejected.length,
    };
    await emit(context, 'erp_sync.push_completed', decodePublicId('esr', runId) ?? '', {
      connection_id: target.connection.id,
      ...summary,
    });
    return { ...summary, results: results.slice(0, MAX_RESULTS) };
  }) satisfies OperationHandler<typeof erpSyncPush>;

  const info = (async (_input, context) => {
    const target = await resolveCaller(runtime, context);
    const described = target.profile.describe();
    return {
      connection_id: target.connection.id,
      connection_name: target.connection.name,
      profile: target.profile.key,
      datasets: described.datasets,
      max_records: described.maxRecords,
      server_time: runtime.now().toISOString(),
    };
  }) satisfies OperationHandler<typeof erpSyncInfo>;

  return { push, info };
}
