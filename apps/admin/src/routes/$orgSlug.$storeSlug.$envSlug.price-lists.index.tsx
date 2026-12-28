import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import { PriceListsPage, priceListMessages, priceListsList } from '../features/price-lists';
import { ListPageSkeleton, listSearchSchema } from '../shared/list';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/price-lists/')({
  validateSearch: listSearchSchema,
  staticData: { title: priceListMessages.title },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'price_lists:read', priceListMessages.title),
  pendingComponent: () => <ListPageSkeleton definition={priceListsList} />,
  component: PriceListsPage,
});
