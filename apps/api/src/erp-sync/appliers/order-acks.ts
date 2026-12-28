import { ApiError, erpSyncError, orderGet, orderUpdateMeta } from '@commerce/contracts';
import { invoke } from '../../gateway/invoke.js';
import type { BatchOf } from '../canonical.js';
import type { ApplierInput } from './applier.js';
import { eachRecord, type Outcome } from './run.js';

// F24 addendum §8.7: the ERP's document number becomes the order's external reference, which takes
// the order out of the next pull.

export async function applyOrderAcks(
  batch: BatchOf<'order_acks'>,
  { runtime, context }: ApplierInput,
): Promise<Outcome[]> {
  return eachRecord(batch.records, async (record) => {
    let order;
    try {
      order = await invoke(
        runtime.handlers,
        orderGet,
        { id: `number:${record.order_number}` },
        context,
      );
    } catch (error) {
      if (error instanceof ApiError && error.items[0]?.code.endsWith('NOT_FOUND') === true) {
        throw erpSyncError('UNKNOWN_ORDER');
      }
      throw error;
    }
    if (order.external_reference === record.erp_number) return { status: 'unchanged' };
    if (order.external_reference !== null) {
      throw erpSyncError('ORDER_ALREADY_ACKNOWLEDGED', undefined, {
        current: order.external_reference,
      });
    }
    await invoke(
      runtime.handlers,
      orderUpdateMeta,
      { id: order.id, external_reference: record.erp_number },
      context,
    );
    return { status: 'applied' };
  });
}
