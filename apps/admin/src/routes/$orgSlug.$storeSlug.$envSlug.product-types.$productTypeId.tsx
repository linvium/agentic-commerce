import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import { DetailPageSkeleton } from '../shared/detail';
import { ProductTypePage, productTypeQuery, productTypesMessages } from '../features/product-types';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/product-types/$productTypeId')({
  staticData: { title: productTypesMessages.title },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'product_types:read', productTypesMessages.title),
  loader: ({ context, params }) =>
    context.queryClient.query(
      productTypeQuery(context.api, context.environmentId, params.productTypeId),
    ),
  pendingComponent: () => (
    <DetailPageSkeleton
      main={[
        { shape: 'form', rows: 6 },
        { shape: 'form', rows: 3 },
      ]}
      rail={[{ rows: 3 }, { rows: 2 }]}
    />
  ),
  // A skeleton needs no minimum time on screen (the router's default holds it 500 ms).
  pendingMinMs: 0,
  component: ProductTypePage,
});
