import {
  ApiError,
  customerGet,
  customerGroupGet,
  erpSyncError,
  OFFLINE_METHOD_TYPES,
  orderGet,
  orderList,
  paymentTransactionList,
  type Customer,
  type Order,
  type OrderSummary,
} from '@commerce/contracts';
import { db } from '@commerce/db';
import type { OperationContext } from '../gateway/handlers.js';
import { invoke } from '../gateway/invoke.js';
import { netOf, round } from './appliers/amounts.js';
import type { ExportAddress, OrderExport } from './canonical.js';
import type { ErpSyncRuntime } from './ports.js';
import type { ErpSyncSettings } from './settings.js';

// F24 addendum §8.6: the orders the ERP has not acknowledged, read with the owners' operations.

const PAGE = 100;
const OFFLINE: readonly string[] = OFFLINE_METHOD_TYPES;

export type Collected = {
  orders: OrderExport[];
  hasMore: boolean;
  rejected: { index: number; key: string; code: string; field?: string }[];
};

/** The method of the order's newest payment transaction, if it has one. */
async function paymentMethodOf(
  runtime: ErpSyncRuntime,
  context: OperationContext,
  orderId: string,
): Promise<string | null> {
  const { items } = await invoke(
    runtime.handlers,
    paymentTransactionList,
    { first: 1, filter: { and: [{ order_id: { eq: orderId } }] } },
    context,
  );
  return items[0]?.method_type ?? null;
}

function exportable(
  order: OrderSummary,
  method: string | null,
  settings: ErpSyncSettings,
): boolean {
  const offline = method !== null && OFFLINE.includes(method);
  const full = (status: string) => status === 'full' || status === 'overcharged';
  if (settings.order_export === 'paid') {
    return offline || full(order.charge_status) || full(order.authorize_status);
  }
  const waiting = order.charge_status === 'none' && order.authorize_status === 'none';
  return !(method !== null && !offline && waiting);
}

const addressOf = (address: Order['shipping_address']): ExportAddress | null =>
  address === null
    ? null
    : {
        first_name: address.first_name,
        last_name: address.last_name,
        company: address.company_name,
        street: [address.street_address_1, address.street_address_2].filter(Boolean).join(', '),
        postal_code: address.postal_code,
        city: address.city,
        country: address.country,
        phone: address.phone,
      };

const trimmed = (rate: string): string => String(Number(rate));

function linesOf(order: Order): OrderExport['lines'] {
  // Bundle components are inside their bundle's line, which carries the price.
  const lines = order.lines.filter(
    (line) => line.bundle_parent_line_id === null && line.quantity > line.quantity_cancelled,
  );
  return lines.map((line, index) => {
    if (!line.sku) {
      throw erpSyncError('ORDER_LINE_WITHOUT_SKU', `lines[${String(index)}].sku`);
    }
    const quantity = line.quantity - line.quantity_cancelled;
    const gross = order.prices_entered_with_tax;
    const unitBaseNet = gross
      ? netOf(line.undiscounted_unit_price.gross, line.tax.rate, 4)
      : round(line.undiscounted_unit_price.net, 4);
    // After every discount, the order's own included.
    const unitNet = gross
      ? netOf(line.total_price.gross, line.tax.rate, 4, quantity)
      : netOf(line.total_price.net, '0', 4, quantity);
    const base = Number(unitBaseNet);
    const discount = base === 0 ? 0 : Math.max(0, (1 - Number(unitNet) / base) * 100);
    const variant = line.variant_name.trim();
    return {
      position: index + 1,
      sku: line.sku,
      name:
        variant === '' || variant === line.product_name
          ? line.product_name
          : `${line.product_name}, ${variant}`,
      quantity,
      unit_base_net: unitBaseNet,
      unit_net: unitNet,
      discount_percent: discount.toFixed(2),
      tax_percent: trimmed(line.tax.rate),
      total_gross: line.total_price.gross,
    };
  });
}

async function customerOf(
  runtime: ErpSyncRuntime,
  context: OperationContext,
  id: string | null | undefined,
): Promise<Customer | null> {
  if (!id) return null;
  try {
    return await invoke(runtime.handlers, customerGet, { id }, context);
  } catch (error) {
    if (error instanceof ApiError && error.items[0]?.code.endsWith('NOT_FOUND') === true) {
      return null;
    }
    throw error;
  }
}

async function build(
  runtime: ErpSyncRuntime,
  context: OperationContext,
  id: string,
  method: string | null,
): Promise<OrderExport> {
  const order = await invoke(runtime.handlers, orderGet, { id }, context);
  const customer = await customerOf(runtime, context, order.customer?.id);
  const billing = order.billing_address;
  const company = billing?.company_name ?? customer?.company_name ?? null;
  const jib = customer?.metadata['jib'];
  const { shipping } = order.totals;
  if (order.number === null || order.placed_at === null) {
    throw new Error('A draft reached the order export.');
  }
  return {
    number: order.number,
    id: order.id,
    placed_at: order.placed_at,
    status: order.status,
    currency: order.currency,
    payment_method_key: method,
    paid: order.payment.charge_status === 'full' || order.payment.charge_status === 'overcharged',
    customer: {
      id: customer?.id ?? null,
      is_company: company !== null && company !== '',
      first_name: customer?.first_name ?? billing?.first_name ?? null,
      last_name: customer?.last_name ?? billing?.last_name ?? null,
      company,
      email: order.customer_email ?? customer?.email ?? null,
      phone: order.customer_phone ?? customer?.phone ?? order.shipping_address?.phone ?? null,
      vat_id: customer?.vat_id ?? billing?.vat_id ?? null,
      jib: typeof jib === 'string' || typeof jib === 'number' ? String(jib) : null,
      group_ids: customer?.groups?.map((group) => group.id) ?? [],
    },
    shipping_address: addressOf(order.shipping_address),
    billing_address: addressOf(billing),
    customer_note: order.customer_note,
    lines: linesOf(order),
    shipping: {
      net: order.prices_entered_with_tax
        ? netOf(shipping.gross, shipping.tax_rate, 4)
        : round(shipping.net, 4),
      gross: shipping.gross,
    },
    total_gross: order.totals.total.gross,
  };
}

/** The oldest `limit` exportable orders, and whether there are more. */
export async function collectOrders(
  runtime: ErpSyncRuntime,
  context: OperationContext,
  settings: ErpSyncSettings,
  limit: number,
): Promise<Collected> {
  const orders: OrderExport[] = [];
  const rejected: Collected['rejected'] = [];
  let after: string | undefined;
  for (;;) {
    const page = await invoke(
      runtime.handlers,
      orderList,
      {
        first: PAGE,
        ...(after === undefined ? {} : { after }),
        sort: [{ field: 'placed_at', direction: 'asc' }],
        filter: {
          and: [
            { external_reference: { is_null: true } },
            { status: { nin: ['draft', 'cancelled', 'expired'] } },
          ],
        },
      },
      context,
    );
    for (const summary of page.items) {
      const key = summary.number ?? summary.id;
      try {
        // An order that cannot be built never blocks the others.
        const found = await db.transaction(async () => {
          const method = await paymentMethodOf(runtime, context, summary.id);
          if (!exportable(summary, method, settings)) return null;
          return orders.length >= limit ? 'more' : build(runtime, context, summary.id, method);
        });
        if (found === 'more') return { orders, hasMore: true, rejected };
        if (found) orders.push(found);
      } catch (error) {
        const item = error instanceof ApiError ? error.items[0] : undefined;
        rejected.push({
          index: rejected.length,
          key,
          code: item?.code ?? 'INTERNAL',
          ...(item?.field === undefined ? {} : { field: item.field }),
        });
      }
    }
    const next = page.page_info.has_next_page ? page.page_info.end_cursor : null;
    if (next === null) return { orders, hasMore: false, rejected };
    after = next;
  }
}

/** `settings.groups` with every customer group reference replaced by the group's id. */
export async function resolvedGroups(
  runtime: ErpSyncRuntime,
  context: OperationContext,
  settings: ErpSyncSettings,
): Promise<ErpSyncSettings> {
  if (!settings.groups) return settings;
  const groups = [];
  for (const entry of settings.groups) {
    let id = entry.customer_group;
    if (id.startsWith('ext:')) {
      try {
        id = (await invoke(runtime.handlers, customerGroupGet, { id }, context)).id;
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
      }
    }
    groups.push({ ...entry, customer_group: id });
  }
  return { ...settings, groups };
}
