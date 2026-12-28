import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import { DetailPageSkeleton } from '../shared/detail';
import { stocktakeMessages, StocktakePage, stocktakeQuery } from '../features/inventory';

/** F10 §12.9 one stocktake: counting, review, result. */
export const Route = createFileRoute(
  '/$orgSlug/$storeSlug/$envSlug/inventory/stocktakes/$stocktakeId',
)({
  staticData: { title: stocktakeMessages.title },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'inventory:read', stocktakeMessages.title),
  loader: ({ context, params }) =>
    context.queryClient.query(
      stocktakeQuery({ ...context.api, environmentId: context.environmentId }, params.stocktakeId),
    ),
  pendingComponent: () => (
    <DetailPageSkeleton main={[{ shape: 'media', rows: 5 }]} rail={[{ rows: 3 }, { rows: 2 }]} />
  ),
  // A skeleton needs no minimum time on screen (the router's default holds it 500 ms).
  pendingMinMs: 0,
  component: StocktakePage,
});
