import { and, db, eq, schema, sql } from '@commerce/db';
import { DatabaseAuditWriter } from '../audit/writer.js';
import type {
  CustomerOrderHistory,
  CustomerOrderListItem,
  CustomerOrderSummary,
} from '../customers/ports.js';
import type { OperationContext } from '../gateway/handlers.js';
import { moveToCustomer } from './privacy.handlers.js';
import { statusLabelOf } from './status-label.js';

// F18's side of the F14 read contract (F14 §8.3, §8.9): the counted orders of a customer are those
// not draft, cancelled or expired and not reissued. Completed returns arrive with F18.10.

const COUNTED = sql`status not in ('draft', 'cancelled', 'expired') and origin <> 'reissue'`;

export class OrderHistoryOfF18 implements CustomerOrderHistory {
  async ordersOf(customerId: string): Promise<number> {
    const found = await db.execute<{ n: string }>(
      sql`select count(*)::text as n from sales_order where customer_id = ${customerId} and ${COUNTED}`,
    );
    return Number(found.rows[0]?.n ?? 0);
  }

  async summariesOf(customerId: string): Promise<CustomerOrderSummary[]> {
    const found = await db.execute<{
      id: string;
      currency: string;
      total: string;
      refunded: string;
      placed_at: Date | string;
    }>(sql`
      select id, currency, total_gross_amount::text as total,
             total_refunded_amount::text as refunded, placed_at
      from sales_order
      where customer_id = ${customerId} and placed_at is not null and ${COUNTED}`);
    return found.rows.map((row) => ({
      id: row.id,
      currency: row.currency,
      total: row.total,
      refunded: row.refunded,
      placedAt: new Date(row.placed_at),
    }));
  }

  async listOf(customerId: string): Promise<CustomerOrderListItem[]> {
    const found = await db.execute<{
      id: string;
      number: string | null;
      currency: string;
      total: string;
      refunded: string;
      placed_at: Date | string;
      status: string;
      refund_status: string;
      charge_status: string;
      payment_due_at: Date | string | null;
      shipment_status: string;
    }>(sql`
      select id, number, currency, total_gross_amount::text as total,
             total_refunded_amount::text as refunded, placed_at, status, refund_status,
             charge_status, payment_due_at, shipment_status
      from sales_order
      where customer_id = ${customerId} and placed_at is not null and status <> 'draft'
      order by placed_at desc, id desc`);
    return found.rows.map((row) => ({
      id: row.id,
      number: row.number,
      currency: row.currency,
      total: row.total,
      refunded: row.refunded,
      placedAt: new Date(row.placed_at),
      statusLabel: statusLabelOf({
        status: row.status,
        refundStatus: row.refund_status,
        chargeStatus: row.charge_status,
        paymentDueAt: row.payment_due_at,
        shipmentStatus: row.shipment_status,
      }),
    }));
  }

  async claimGuestOrders(
    context: OperationContext,
    customerId: string,
    email: string,
  ): Promise<void> {
    const orders = await db
      .select()
      .from(schema.salesOrder)
      .where(
        and(
          eq(schema.salesOrder.customer_email, email),
          sql`${schema.salesOrder.customer_id} is null and ${schema.salesOrder.status} <> 'draft'`,
        ),
      )
      .for('update');
    const deps = { audit: new DatabaseAuditWriter(), now: () => new Date() };
    for (const order of orders) await moveToCustomer(deps, context, order, customerId);
  }

  completedReturnsOf(): Promise<number> {
    return Promise.resolve(0);
  }
}
