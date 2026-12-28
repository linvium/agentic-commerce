import { createFileRoute } from '@tanstack/react-router';
import { shellMessages } from '../app/messages';
import { requirePermission } from '../app/require-permission';
import { DraftPage, DraftPendingPage, draftQuery } from '../features/orders';

/** F18 §12.6 the draft order editor. */
export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/draft-orders/$draftId')({
  staticData: { title: shellMessages.pages.draftOrdersTitle },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'draft_orders:read', shellMessages.pages.draftOrdersTitle),
  // A cached record (preloaded on hover) opens at once; the page refetches it when it mounts.
  loader: ({ context, params }) =>
    context.queryClient.query({
      ...draftQuery(context.api, context.environmentId, params.draftId),
      staleTime: 'static',
    }),
  preloadStaleTime: 0,
  pendingComponent: DraftPendingPage,
  pendingMinMs: 0,
  component: DraftPage,
});
