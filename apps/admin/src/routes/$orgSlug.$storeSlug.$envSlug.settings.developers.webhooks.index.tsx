import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import { webhookMessages, WebhooksPage } from '../features/webhooks';
import { listSearchSchema } from '../shared/list';

/** F04 §12.3 the webhook endpoints; list state in the URL (F25 8.2). */
export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/settings/developers/webhooks/')(
  {
    validateSearch: listSearchSchema,
    staticData: { title: webhookMessages.title },
    beforeLoad: ({ context }) => requirePermission(context, 'webhooks:read', webhookMessages.title),
    component: WebhooksPage,
  },
);
