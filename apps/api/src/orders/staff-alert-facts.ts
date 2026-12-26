import { db, sql } from '@commerce/db';
import { currencyDecimals, formatAmount, parseAmount } from '../payments/money.js';
import type { OrderAlertFacts, WaitingOrder } from '../staff-notifications/ports.js';

// F18's side of the F25 staff alerts (slice F25.9): the router asks about orders here and never
// reads `sales_order` itself. Runs in the environment scope.

/** Fewer orders than this say nothing about what a usual order is. */
const MIN_ORDERS_FOR_AVERAGE = 10;
/** An order left longer than this was left on purpose (or predates the alert). */
const WAITING_WINDOW_DAYS = 14;

export class F18OrderAlertFacts implements OrderAlertFacts {
  async order(orderId: string) {
    const found = await db.execute<{ number: string; channel_id: string }>(sql`
      select number, channel_id from sales_order where id = ${orderId}::uuid`);
    const row = found.rows[0];
    return row ? { number: row.number, channelId: row.channel_id } : null;
  }

  async isFirstOrder(orderId: string): Promise<boolean> {
    const found = await db.execute(sql`
      select 1 from sales_order o join sales_order earlier
          on lower(earlier.customer_email::text) = lower(o.customer_email::text)
         and earlier.id <> o.id and earlier.status not in ('draft', 'cancelled', 'expired')
         and earlier.created_at <= o.created_at
       where o.id = ${orderId}::uuid limit 1`);
    return found.rows.length === 0;
  }

  async averageTotal(currency: string): Promise<string | null> {
    const found = await db.execute<{ orders: number; average: string | null }>(sql`
      select count(*)::int as orders, round(avg(total_gross_amount), 4)::text as average
        from sales_order
       where currency = ${currency} and status not in ('draft', 'cancelled', 'expired')
         and placed_at > now() - interval '90 days'`);
    const row = found.rows[0];
    if (!row?.average || row.orders < MIN_ORDERS_FOR_AVERAGE) return null;
    return formatAmount(parseAmount(row.average), await currencyDecimals(currency));
  }

  /**
   * Orders ready to be packed for at least `hours`: confirmed, not on hold, and paid or never
   * waiting for a payment (cash on delivery has no `payment_due_at`).
   */
  async waiting(hours: number, now: Date): Promise<WaitingOrder[]> {
    const found = await db.execute<{
      id: string;
      number: string;
      channel_id: string;
      hours: number;
    }>(sql`
      select id, number, channel_id, floor(extract(epoch from (${now}::timestamptz - since)) / 3600)::int as hours
        from (select id, number, channel_id, coalesce(paid_at, placed_at, created_at) as since
                from sales_order
               where status in ('unfulfilled', 'partially_fulfilled') and not is_on_hold
                 and (charge_status in ('full', 'overcharged') or authorize_status = 'full'
                      or payment_due_at is null)) o
       where since <= ${now}::timestamptz - make_interval(hours => ${hours})
         and since > ${now}::timestamptz - make_interval(days => ${WAITING_WINDOW_DAYS})
       order by since limit 500`);
    return found.rows.map((row) => ({
      id: row.id,
      number: row.number,
      channelId: row.channel_id,
      hours: row.hours,
    }));
  }
}
