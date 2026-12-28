import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import { GiftCardsPage, giftCardMessages, giftCardsList } from '../features/gift-cards';
import { ListPageSkeleton, listSearchSchema } from '../shared/list';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/gift-cards/')({
  validateSearch: listSearchSchema,
  staticData: { title: giftCardMessages.title },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'gift_cards:read', giftCardMessages.title),
  pendingComponent: () => <ListPageSkeleton definition={giftCardsList} />,
  component: GiftCardsPage,
});
