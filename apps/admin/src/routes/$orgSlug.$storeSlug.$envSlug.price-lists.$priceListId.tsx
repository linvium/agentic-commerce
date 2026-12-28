import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { requirePermission } from '../app/require-permission';
import { DetailPageSkeleton } from '../shared/detail';
import { PriceListPage, priceListMessages, priceListQuery } from '../features/price-lists';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/price-lists/$priceListId')({
  // The tab is URL state (05 §1 principle 2).
  validateSearch: z.object({
    tab: z.enum(['general', 'assignments', 'prices', 'preview']).optional(),
  }),
  staticData: { title: priceListMessages.title },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'price_lists:read', priceListMessages.title),
  loader: ({ context, params }) =>
    context.queryClient.query(
      priceListQuery(context.api, context.environmentId, params.priceListId),
    ),
  pendingComponent: () => <DetailPageSkeleton main={[{ shape: 'form', rows: 6 }]} rail={[]} />,
  // A skeleton needs no minimum time on screen (the router's default holds it 500 ms).
  pendingMinMs: 0,
  component: PriceListPage,
});
