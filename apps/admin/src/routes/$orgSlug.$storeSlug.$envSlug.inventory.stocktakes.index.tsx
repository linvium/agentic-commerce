import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import { stocktakeMessages, StocktakesPage, stocktakesListFor } from '../features/inventory';
import { ListPageSkeleton, listSearchSchema } from '../shared/list';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/inventory/stocktakes/')({
  validateSearch: listSearchSchema,
  staticData: { title: stocktakeMessages.title },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'inventory:read', stocktakeMessages.title),
  pendingComponent: () => <ListPageSkeleton definition={stocktakesListFor([])} />,
  component: StocktakesPage,
});
