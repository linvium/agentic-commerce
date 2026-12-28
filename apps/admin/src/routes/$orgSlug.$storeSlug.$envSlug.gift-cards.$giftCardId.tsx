import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import {
  GiftCardPage,
  GiftCardPendingPage,
  giftCardMessages,
  giftCardQuery,
} from '../features/gift-cards';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/gift-cards/$giftCardId')({
  staticData: { title: giftCardMessages.title },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'gift_cards:read', giftCardMessages.title),
  // A cached record (preloaded on hover) opens at once; the page refetches it when it mounts.
  loader: ({ context, params }) =>
    context.queryClient.query({
      ...giftCardQuery(context.api, context.environmentId, params.giftCardId),
      staleTime: 'static',
    }),
  preloadStaleTime: 0,
  pendingComponent: GiftCardPendingPage,
  pendingMinMs: 0,
  component: GiftCardPage,
});
