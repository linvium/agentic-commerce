import {
  ALERT_SOURCES,
  decodePublicId,
  encodePublicId,
  type AlertEvent,
} from '@commerce/contracts';
import { db, sql, type schema } from '@commerce/db';
import { formatAmount, parseAmount, currencyDecimals } from '../payments/money.js';
import type { AlertTextKey } from './messages.js';
import type { StaffNotificationsDependencies } from './ports.js';

// F25 §8.6.1: what one domain event tells staff. Pure reading of the event's payload, plus the
// facts the order module answers; who gets it and how is the router's (`router.ts`).

type Data = Record<string, unknown>;
export type AlertParams = {
  /** Formatted per recipient, because the language decides how money is written. */
  money?: { amount: string; currency: string };
  values: Record<string, string | number>;
  /** What the alert is about; repeated alerts count the different ones. */
  subject: string;
};
export type Alert = {
  alertType: string;
  text: AlertTextKey;
  params: AlertParams;
  link: schema.StaffNotificationLink | null;
  /** Alerts with the same key are counted on one unread notification (§8.6.3). */
  groupKey: string | null;
  event: AlertEvent;
  sourceId: string;
  /** Also told to the person who caused it, who otherwise knows already. */
  tellsActor?: boolean;
};

const record = (value: unknown): Data =>
  typeof value === 'object' && value !== null ? (value as Data) : {};
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const uuid = (prefix: string, value: unknown): string | null =>
  typeof value === 'string' ? (decodePublicId(prefix, value) ?? null) : null;

async function channelName(channelId: string | null): Promise<string> {
  if (channelId === null) return '';
  const found = await db.execute<{ name: string }>(
    sql`select name from channel where id = ${channelId}::uuid`,
  );
  return found.rows[0]?.name ?? '';
}

const orderLink = (id: string) => ({
  route: `/orders/${encodePublicId('ord', id)}`,
  entity_type: 'order',
  entity_id: encodePublicId('ord', id),
});

/** §5.14.1: without an own threshold, an order five times the usual one is a high-value order. */
const HIGH_VALUE_FACTOR = 5n;

export async function alertsOf(
  deps: Pick<StaffNotificationsDependencies, 'orders'>,
  signal: schema.StaffAlertSignalRow,
): Promise<Alert[]> {
  const types = ALERT_SOURCES[signal.event_type];
  if (!types) return [];
  const data = signal.data;
  const base = { sourceId: signal.event_id, groupKey: null };
  const event: AlertEvent = { channelId: signal.channel_id, data };
  const one = (
    alertType: string,
    params: Partial<AlertParams> & { subject: string },
    rest: Partial<Alert> = {},
  ): Alert[] => [
    {
      ...base,
      alertType,
      text: alertType as AlertTextKey,
      params: { values: {}, ...params },
      link: null,
      event,
      ...rest,
    },
  ];

  switch (signal.event_type) {
    case 'order.created':
    case 'order.cancelled': {
      const orderId = uuid('ord', data['id']);
      if (!orderId) return [];
      if (signal.event_type === 'order.cancelled' && signal.actor_type !== 'customer') return [];
      const currency = text(data['currency']);
      const total = text(record(record(data['totals'])['total'])['gross']);
      const params: AlertParams = {
        subject: orderId,
        values: { number: text(data['number']), channel: await channelName(signal.channel_id) },
        money: { amount: total, currency },
      };
      const link = orderLink(orderId);
      if (signal.event_type === 'order.cancelled') {
        return one('order.cancelled_by_customer', params, { link });
      }
      const average = await deps.orders.averageTotal(currency);
      const facts = {
        total,
        is_first_order: await deps.orders.isFirstOrder(orderId),
        default_min_total:
          average === null
            ? null
            : formatAmount(
                parseAmount(average) * HIGH_VALUE_FACTOR,
                await currencyDecimals(currency),
              ),
      };
      return types.flatMap((alertType) =>
        one(alertType, params, { link, event: { ...event, data: facts } }),
      );
    }
    case 'order.return.requested': {
      const found = record(data['return']);
      const id = text(found['id']);
      return one(
        'order.return_requested',
        {
          subject: id,
          values: { number: text(found['number']), order: text(record(data['order'])['number']) },
        },
        { link: { route: `/returns/${id}`, entity_type: 'order_return', entity_id: id } },
      );
    }
    case 'payment.transaction.failed':
    case 'payment.transaction.chargeback': {
      // A payment of a checkout is the shopper's to repeat; staff hear about orders.
      const orderId = uuid('ord', data['order_id']);
      const order = orderId ? await deps.orders.order(orderId) : null;
      if (!orderId || !order) return [];
      const what = record(data['event']);
      const money = {
        amount: text(what['amount']) || text(record(data['amounts'])['requested']),
        currency: text(what['currency']) || text(data['currency']),
      };
      const alertType = types[0] ?? '';
      return one(
        alertType,
        { subject: orderId, values: { number: order.number }, money },
        { link: orderLink(orderId), event: { ...event, channelId: order.channelId } },
      );
    }
    case 'checkout.completion_failed':
      return one('checkout.payment_stuck', {
        subject: text(data['checkout_id']),
        values: { checkout: text(data['checkout_id']), code: text(data['code']) },
      });
    case 'stock.low': {
      const warehouse = text(data['warehouse_id']);
      const variant = text(data['variant_id']);
      return one(
        'stock.low',
        {
          subject: variant,
          values: {
            name: text(data['sku']) || variant,
            left: Number(data['sellable'] ?? 0),
            point: Number(data['reorder_point'] ?? 0),
          },
        },
        {
          groupKey: `stock.low:${warehouse}`,
          link: { route: '/inventory', entity_type: 'warehouse', entity_id: warehouse },
        },
      );
    }
    case 'variant.out_of_stock': {
      const variant = text(data['variant_id']);
      return one(
        'variant.out_of_stock',
        { subject: variant, values: { name: text(data['sku']) || variant } },
        {
          groupKey: 'variant.out_of_stock',
          link: { route: '/inventory', entity_type: 'variant', entity_id: variant },
        },
      );
    }
    case 'review.submitted': {
      const id = text(data['id']);
      return one(
        'review.submitted',
        { subject: id, values: { rating: Number(data['rating'] ?? 0) } },
        {
          groupKey: 'review.submitted',
          link: { route: '/reviews', entity_type: 'review', entity_id: id },
        },
      );
    }
    case 'customer.gdpr_export_requested':
      return one(
        'customer.gdpr_request',
        { subject: text(data['request_id']) },
        {
          link: {
            route: '/customers/gdpr-requests',
            entity_type: 'gdpr_request',
            entity_id: text(data['request_id']),
          },
        },
      );
    case 'gift_card.issued': {
      const id = text(data['id']);
      const amount = text(data['initial_balance']);
      return one(
        'gift_card.large_issue',
        { subject: id, money: { amount, currency: text(data['currency']) } },
        {
          event: { ...event, data: { amount } },
          link: { route: `/gift-cards/${id}`, entity_type: 'gift_card', entity_id: id },
        },
      );
    }
    case 'channel_price_rule.run_completed': {
      const run = record(data['run']);
      const failed = run['status'] === 'failed';
      // Every price change runs the rules; only what someone waits for, or what broke, is news.
      if (run['dry_run'] === true || (!failed && run['trigger'] !== 'manual')) return [];
      const id = text(run['rule_id']);
      return one(
        'price_rule.run_finished',
        { subject: id },
        {
          text: failed ? 'price_rule.failed' : 'price_rule.run_finished',
          tellsActor: true,
          link: {
            route: `/price-lists/channel-pricing/${id}`,
            entity_type: 'channel_price_rule',
            entity_id: id,
          },
        },
      );
    }
    case 'webhook_endpoint.disabled':
      return one(
        'webhook.endpoint_failing',
        { subject: text(data['id']), values: { name: text(data['name']) } },
        { groupKey: `webhook:${text(data['id'])}` },
      );
    case 'integration.connection.health_changed': {
      if (data['to'] !== 'error') return [];
      const id = text(data['connection_id']);
      return one(
        'integration.unhealthy',
        {
          subject: id,
          values: { name: text(data['definition_key']), message: text(data['message']) },
        },
        {
          groupKey: `integration:${id}`,
          link: {
            route: `/extensions/integrations/${id}`,
            entity_type: 'integration_connection',
            entity_id: id,
          },
        },
      );
    }
    case 'journey.step.failed': {
      const id = text(data['journey_id']);
      return one(
        'automation.error',
        // Every failed step counts, also several of one automation.
        { subject: signal.event_id },
        {
          groupKey: `journey:${id}`,
          link: {
            route: `/campaigns/automations/${id}`,
            entity_type: 'journey',
            entity_id: id,
          },
        },
      );
    }
    case 'sender_identity.verification_changed': {
      const status = data['new_status'];
      if (status !== 'degraded' && !(status === 'failed' && data['old_status'] !== 'pending')) {
        return [];
      }
      return one(
        'messaging.deliverability',
        {
          subject: text(data['sender_identity_id']),
          values: { name: text(data['domain']) },
        },
        {
          link: {
            route: '/settings/messaging',
            entity_type: 'sender_identity',
            entity_id: text(data['sender_identity_id']),
          },
        },
      );
    }
    default:
      return [];
  }
}
