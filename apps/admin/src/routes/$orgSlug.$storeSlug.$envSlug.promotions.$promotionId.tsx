import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import {
  PromotionPage,
  PromotionPendingPage,
  discountsMessages,
  promotionQuery,
} from '../features/discounts';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/promotions/$promotionId')({
  staticData: { title: discountsMessages.title },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'discounts:read', discountsMessages.title),
  // A cached record (preloaded on hover) opens at once; the page refetches it when it mounts.
  loader: ({ context, params }) =>
    context.queryClient.query({
      ...promotionQuery(context.api, context.environmentId, params.promotionId),
      staleTime: 'static',
    }),
  preloadStaleTime: 0,
  pendingComponent: PromotionPendingPage,
  pendingMinMs: 0,
  component: PromotionPage,
});
