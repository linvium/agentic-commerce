import { ApiError, inventorySyncLevels, warehouseGet } from '@commerce/contracts';
import { db } from '@commerce/db';
import { invoke } from '../../gateway/invoke.js';
import type { BatchOf, StockRecord } from '../canonical.js';
import { requiredReference } from '../settings.js';
import type { ApplierInput } from './applier.js';
import { invalidRecord, refusal, type Outcome } from './run.js';

// F24 addendum §8.5: `inventory.sync_levels` of F10 does the work and judges each item.

/** The most items of one `inventory.sync_levels` call. */
const CHUNK = 1000;

type Item = { index: number; key: string; record: StockRecord };

export async function applyStock(
  batch: BatchOf<'stock'>,
  { runtime, context, target, settings }: ApplierInput,
): Promise<Outcome[]> {
  const warehouse = await requiredReference('warehouse', settings.warehouse, (id) =>
    invoke(runtime.handlers, warehouseGet, { id }, context),
  );

  /** One call of the owner in a savepoint: its outcome per item of `items`. */
  async function sync(items: readonly Item[]): Promise<Outcome[]> {
    const result = await db.transaction(() =>
      invoke(
        runtime.handlers,
        inventorySyncLevels,
        {
          connection_id: target.connection.id,
          mode: 'absolute',
          items: items.map(({ record }) => ({
            sku: record.sku,
            warehouse: warehouse.id,
            quantity: Math.max(0, record.quantity),
            as_of: batch.asOf.toISOString(),
          })),
        },
        context,
      ),
    );
    return result.items.map((entry): Outcome => {
      const item = items[entry.index];
      if (!item) throw new Error('inventory.sync_levels answered for an item it was not given.');
      const { index, key, record } = item;
      if (entry.status === 'skipped') {
        return { index, key, status: 'rejected', code: entry.code ?? 'STALE_SNAPSHOT' };
      }
      if (entry.status === 'error') {
        return { index, key, status: 'rejected', code: entry.code ?? 'INTERNAL' };
      }
      return {
        index,
        key,
        status: entry.status === 'applied' ? 'applied' : 'unchanged',
        ...(record.quantity < 0 ? { warnings: ['NEGATIVE_QUANTITY_CLAMPED'] } : {}),
      };
    });
  }

  const outcomes: Outcome[] = [];
  const items: Item[] = [];
  for (const parsed of batch.records) {
    if (parsed.ok) items.push(parsed);
    else outcomes.push(invalidRecord(parsed));
  }
  for (let start = 0; start < items.length; start += CHUNK) {
    const chunk = items.slice(start, start + CHUNK);
    try {
      outcomes.push(...(await sync(chunk)));
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      // The owner refused the whole call: find the record it was about, one by one (D6).
      for (const item of chunk) {
        try {
          outcomes.push(...(await sync([item])));
        } catch (single) {
          if (!(single instanceof ApiError)) throw single;
          outcomes.push(refusal(item, single));
        }
      }
    }
  }
  return outcomes;
}
