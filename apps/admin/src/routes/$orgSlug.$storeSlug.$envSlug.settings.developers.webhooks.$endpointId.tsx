import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import { webhookMessages, WebhookPage, webhookQuery, webhookSearch } from '../features/webhooks';

export const Route = createFileRoute(
  '/$orgSlug/$storeSlug/$envSlug/settings/developers/webhooks/$endpointId',
)({
  validateSearch: webhookSearch,
  staticData: { title: webhookMessages.title },
  beforeLoad: ({ context }) => requirePermission(context, 'webhooks:read', webhookMessages.title),
  loader: ({ context, params }) =>
    context.queryClient.query(
      webhookQuery({ ...context.api, environmentId: context.environmentId }, params.endpointId),
    ),
  component: WebhookPage,
});
