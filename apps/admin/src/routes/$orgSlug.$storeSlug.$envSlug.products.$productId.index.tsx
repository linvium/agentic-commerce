import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import { DetailPageSkeleton } from '../shared/detail';
import { ProductEditorPage, productMessages, productQuery } from '../features/products';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/products/$productId/')({
  staticData: { title: productMessages.title },
  beforeLoad: ({ context }) => requirePermission(context, 'products:read', productMessages.title),
  loader: ({ context, params }) =>
    context.queryClient.query(productQuery(context.api, context.environmentId, params.productId)),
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
  component: function ProductRoute() {
    const { productId } = Route.useParams();
    return <ProductEditorPage productId={productId} />;
  },
});
