import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import { WebhookCreatePage, webhookMessages } from '../features/webhooks';

export const Route = createFileRoute(
  '/$orgSlug/$storeSlug/$envSlug/settings/developers/webhooks/new',
)({
  staticData: { title: webhookMessages.form.createTitle },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'webhooks:write', webhookMessages.form.createTitle),
  component: WebhookCreatePage,
});
