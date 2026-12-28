import { createFileRoute } from '@tanstack/react-router';
import { shellMessages } from '../app/messages';
import { requirePermission } from '../app/require-permission';
import { ReturnPage, ReturnPendingPage, returnQuery } from '../features/orders';

/** F18 §12.5 the return detail. */
export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/returns/$returnId')({
  staticData: { title: shellMessages.pages.returnsTitle },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'returns:read', shellMessages.pages.returnsTitle),
  // A cached record (preloaded on hover) opens at once; the page refetches it when it mounts.
  loader: ({ context, params }) =>
    context.queryClient.query({
      ...returnQuery(context.api, context.environmentId, params.returnId),
      staleTime: 'static',
    }),
  preloadStaleTime: 0,
  pendingComponent: ReturnPendingPage,
  pendingMinMs: 0,
  component: ReturnPage,
});
