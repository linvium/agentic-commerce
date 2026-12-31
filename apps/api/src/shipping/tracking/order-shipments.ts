import type { StorefrontOrder } from '@commerce/contracts';
import { db, sql } from '@commerce/db';
import { shipments } from './shipments.js';

type OrderShipment = NonNullable<StorefrontOrder['shipments']>[number];

const MAX_EVENTS = 50;

/**
 * The parcels of an order (raw uuid) as its shopper sees them (F18 §9.11), oldest first: the live
 * labels and the shipments without one. Without returns, and without what is for staff only (the
 * carrier account, the price, carrier codes and texts). Runs inside the caller's environment scope.
 */
export async function orderShipments(
  environmentId: string,
  orderId: string,
  now: Date,
): Promise<OrderShipment[]> {
  const found = await db.execute<{
    carrier: string | null;
    tracking_number: string | null;
    tracking_url: string | null;
    status: OrderShipment['status'] | null;
    last_update_at: string;
    estimated_delivery_on: string | null;
    events: OrderShipment['events'] | null;
  }>(sql`
    select s.carrier, s.tracking_number, s.tracking_url, s.tracking_status as status,
      s.last_update_at, s.estimated_delivery_on::text as estimated_delivery_on,
      (select json_agg(e) from (
        select t.status, t.occurred_at, t.location->>'city' as city
        from shipment_tracking_event t
        where t.order_id = s.order_id
          and case s.kind when 'label' then t.shipment_label_id = s.id
            else t.fulfillment_id = s.id and t.shipment_label_id is null end
        order by t.occurred_at desc, t.received_at desc
        limit ${MAX_EVENTS}) e) as events
    from ${shipments(environmentId, now)} s
    where s.order_id = ${orderId}::uuid and not s.is_return
      and (s.label_status is null or s.label_status in ('purchased', 'void_failed'))
    order by s.created_at, s.id`);
  return found.rows.map((row) => ({
    carrier: row.carrier,
    tracking_number: row.tracking_number,
    tracking_url: row.tracking_url,
    status: row.status ?? 'label_created',
    updated_at: new Date(row.last_update_at).toISOString(),
    estimated_delivery_on: row.estimated_delivery_on,
    events: (row.events ?? []).map((event) => ({
      ...event,
      occurred_at: new Date(event.occurred_at).toISOString(),
    })),
  }));
}
