import { webhookEndpointList, type WebhookEndpointWithStats } from '@commerce/contracts';
import type { ListDefinition, ListRow } from '../../../shared/list';
import {
  EventsCell,
  LastDeliveryCell,
  LatencyCell,
  RateCell,
  UrlCell,
  WebhookStatusCell,
} from '../components/webhook-cells';
import { webhookMessages as m } from './messages';

const asWebhook = (row: unknown) => row as WebhookEndpointWithStats;
const LIST = '/settings/developers/webhooks';
const ADD = {
  label: m.add,
  href: (base: string) => `${base}${LIST}/new`,
  permission: 'webhooks:write',
};

/** Settings › Webhooks (F04 §12.3) over `webhook_endpoint.list`. */
export const webhooksList: ListDefinition<WebhookEndpointWithStats & ListRow> = {
  resourceKey: 'webhooks',
  operation: webhookEndpointList,
  title: m.title,
  resourceName: m.resource,
  countLabel: m.count,
  rowLabel: (row) => row.name,
  rowHref: (row, base) => `${base}${LIST}/${row.id}`,
  defaultSort: [{ field: 'created_at', direction: 'desc' }],
  columns: [
    {
      key: 'name',
      label: m.columns.name,
      type: 'link',
      sortable: true,
      default: true,
      minWidth: 180,
    },
    {
      key: 'target_url',
      label: m.columns.url,
      type: 'custom',
      default: true,
      minWidth: 220,
      render: (row) => <UrlCell webhook={asWebhook(row)} />,
    },
    {
      key: 'subscriptions',
      label: m.columns.events,
      type: 'custom',
      default: true,
      minWidth: 240,
      render: (row) => <EventsCell webhook={asWebhook(row)} />,
    },
    {
      key: 'status',
      label: m.columns.status,
      type: 'custom',
      default: true,
      render: (row) => <WebhookStatusCell webhook={asWebhook(row)} />,
    },
    {
      key: 'success_rate',
      label: m.columns.success,
      type: 'custom',
      default: true,
      render: (row) => <RateCell webhook={asWebhook(row)} />,
    },
    {
      key: 'p95',
      label: m.columns.p95,
      type: 'custom',
      default: true,
      render: (row) => <LatencyCell webhook={asWebhook(row)} />,
    },
    {
      key: 'last_delivery',
      label: m.columns.lastDelivery,
      type: 'custom',
      default: true,
      render: (row) => <LastDeliveryCell webhook={asWebhook(row)} />,
    },
    {
      key: 'kind',
      label: m.columns.kind,
      type: 'status',
      statuses: {
        async: { label: m.kinds.async, tone: 'neutral' },
        sync: { label: m.kinds.sync, tone: 'info' },
      },
    },
    { key: 'created_at', label: m.columns.created, type: 'datetime', sortable: true },
  ],
  filterFields: [
    {
      key: 'status',
      label: m.columns.status,
      editor: 'multi_select',
      options: (['active', 'paused', 'disabled'] as const).map((value) => ({
        value,
        label: m.statuses[value],
      })),
    },
    {
      key: 'kind',
      label: m.columns.kind,
      editor: 'multi_select',
      options: (['async', 'sync'] as const).map((value) => ({ value, label: m.kinds[value] })),
    },
  ],
  bulkActions: [],
  primaryAction: ADD,
  emptyState: { title: m.emptyTitle, body: m.emptyBody, cta: ADD },
};
