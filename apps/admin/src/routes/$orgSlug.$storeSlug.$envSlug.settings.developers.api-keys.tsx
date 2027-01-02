import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import { apiKeyMessages, ApiKeysPage } from '../features/api-keys';
import { listSearchSchema } from '../shared/list';

/** F04 §12.2 the API keys; list state and the open key in the URL (F25 8.2). */
export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/settings/developers/api-keys')({
  validateSearch: listSearchSchema,
  staticData: { title: apiKeyMessages.title },
  beforeLoad: ({ context }) => requirePermission(context, 'api_keys:read', apiKeyMessages.title),
  component: ApiKeysPage,
});
