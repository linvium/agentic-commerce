import {
  ApiError,
  erpSyncError,
  fulfillmentMarkShipped,
  fulfillmentSetTracking,
  orderCancel,
  orderFulfill,
  orderGet,
  warehouseGet,
  type Order,
} from '@commerce/contracts';
import { invoke } from '../../gateway/invoke.js';
import type { BatchOf, OrderStatusRecord } from '../canonical.js';
import { requiredReference } from '../settings.js';
import { withPermission, type ApplierInput } from './applier.js';
import { eachRecord, type Applied, type Outcome } from './run.js';

// F24 addendum §8.8: the ERP cancels or ships an order; the orders module decides whether it may.

/** Refusals that are about the caller or the moment, not about the order's state. */
const NOT_THE_ORDER = new Set(['PERMISSION_DENIED', 'VERSION_CONFLICT', 'INTERNAL']);

/** Runs a call of the orders module; its refusal becomes `ORDER_STATE` with the owner's code. */
async function onOrder<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    const code = error instanceof ApiError ? error.items[0]?.code : undefined;
    if (code === undefined || NOT_THE_ORDER.has(code)) throw error;
    throw erpSyncError('ORDER_STATE', undefined, { code });
  }
}

async function find(input: ApplierInput, reference: string): Promise<Order> {
  const { runtime, context } = input;
  for (const id of [`ext:${reference}`, `number:${reference}`]) {
    try {
      return await invoke(runtime.handlers, orderGet, { id }, context);
    } catch (error) {
      if (!(error instanceof ApiError) || error.items[0]?.code.endsWith('NOT_FOUND') !== true) {
        throw error;
      }
    }
  }
  throw erpSyncError('UNKNOWN_ORDER');
}

async function cancel(
  { runtime, context }: ApplierInput,
  order: Order,
  record: OrderStatusRecord,
): Promise<Applied> {
  if (order.status === 'cancelled') return { status: 'unchanged' };
  await onOrder(() =>
    invoke(
      runtime.handlers,
      orderCancel,
      {
        id: order.id,
        reason: 'staff_other',
        ...(record.note === undefined ? {} : { note: record.note }),
        refund: 'grant',
        notify_customer: true,
      },
      // Money already taken becomes a refund for staff to review, never an automatic payout.
      withPermission(context, 'orders:refund'),
    ),
  );
  return { status: 'applied' };
}

async function ship(
  { runtime, context }: ApplierInput,
  order: Order,
  record: OrderStatusRecord,
  warehouseId: string,
): Promise<Applied> {
  const { handlers } = runtime;
  const tracking = {
    ...(record.tracking_number === undefined ? {} : { tracking_number: record.tracking_number }),
    ...(record.carrier === undefined ? {} : { carrier: record.carrier }),
  };
  const live = order.fulfillments.filter((entry) => entry.status !== 'cancelled');
  // A bundle leaves as its components: the parent line is not fulfilled itself.
  const parents = new Set(order.lines.map((line) => line.bundle_parent_line_id));
  const lines = order.lines
    .filter((line) => line.quantity_to_fulfill > 0 && !parents.has(line.id))
    .map((line) => ({ order_line_id: line.id, quantity: line.quantity_to_fulfill }));
  if (lines.length > 0 || live.length === 0) {
    await onOrder(() =>
      invoke(
        handlers,
        orderFulfill,
        {
          id: order.id,
          warehouse_id: warehouseId,
          lines,
          ...tracking,
          mark_as_shipped: true,
          confirm_order: true,
          allow_stock_to_be_exceeded: true,
          notify_customer: true,
        },
        context,
      ),
    );
    return { status: 'applied' };
  }

  // Everything is fulfilled already: hand over what has not left, or correct the tracking number.
  let status: Applied['status'] = 'unchanged';
  const waiting = live.filter((entry) => entry.status === 'fulfilled');
  const only = live.length === 1 ? live[0] : undefined;
  if (
    only &&
    record.tracking_number !== undefined &&
    only.tracking_number !== record.tracking_number
  ) {
    await onOrder(() =>
      invoke(
        handlers,
        fulfillmentSetTracking,
        {
          id: only.id,
          tracking_number: record.tracking_number ?? null,
          ...(record.carrier === undefined ? {} : { carrier: record.carrier }),
        },
        context,
      ),
    );
    status = 'applied';
  }
  for (const entry of waiting) {
    await onOrder(() =>
      invoke(handlers, fulfillmentMarkShipped, { id: entry.id, notify_customer: true }, context),
    );
    status = 'applied';
  }
  return { status };
}

export async function applyOrderStatuses(
  batch: BatchOf<'order_statuses'>,
  input: ApplierInput,
): Promise<Outcome[]> {
  const { runtime, context, settings } = input;
  const ships = batch.records.some((entry) => entry.ok && entry.record.status === 'shipped');
  const warehouse = ships
    ? await requiredReference('warehouse', settings.warehouse, (id) =>
        invoke(runtime.handlers, warehouseGet, { id }, context),
      )
    : undefined;
  return eachRecord(batch.records, async (record) => {
    const order = await find(input, record.order_ref);
    return record.status === 'cancelled' || !warehouse
      ? cancel(input, order, record)
      : ship(input, order, record, warehouse.id);
  });
}
