import type { WebhookDelivery } from '@commerce/contracts';

export const WEBHOOK_TABS = ['overview', 'deliveries', 'replays', 'test', 'settings'] as const;
export type WebhookTab = (typeof WEBHOOK_TABS)[number];

export const DELIVERY_STATUSES = [
  'pending',
  'in_flight',
  'retrying',
  'succeeded',
  'failed',
  'discarded',
  'blocked',
] as const satisfies readonly WebhookDelivery['status'][];

/** The URL of an endpoint's page: the tab, the filters of its deliveries and the open delivery. */
export type WebhookSearch = {
  tab?: WebhookTab | undefined;
  status?: WebhookDelivery['status'] | undefined;
  event?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  delivery?: string | undefined;
};

const text = (value: unknown) => (typeof value === 'string' && value !== '' ? value : undefined);
const day = (value: unknown) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;

export function webhookSearch(search: Record<string, unknown>): WebhookSearch {
  return {
    tab: WEBHOOK_TABS.find((tab) => tab === search['tab']),
    status: DELIVERY_STATUSES.find((status) => status === search['status']),
    event: text(search['event']),
    from: day(search['from']),
    to: day(search['to']),
    delivery: text(search['delivery']),
  };
}

/** The moment a chosen day starts, or the one after it ends, on the clock of the reader. */
export function dayStart(value: string, after = 0): string {
  const [year, month, date] = value.split('-').map(Number) as [number, number, number];
  return new Date(year, month - 1, date + after).toISOString();
}
