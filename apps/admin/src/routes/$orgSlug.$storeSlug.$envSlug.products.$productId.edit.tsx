import { createFileRoute } from '@tanstack/react-router';
import { AlignLeft, Boxes, Globe, Image as ImageIcon, Tag } from 'lucide-react';
import { requirePermission } from '../app/require-permission';
import { DetailPageSkeleton } from '../shared/detail';
import { ProductEditorPage, productMessages, productQuery } from '../features/products';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/products/$productId/edit')({
  staticData: { title: productMessages.title },
  beforeLoad: ({ context }) => requirePermission(context, 'products:read', productMessages.title),
  loader: ({ context, params }) =>
    context.queryClient.query(productQuery(context.api, context.environmentId, params.productId)),
  pendingComponent: () => (
    <DetailPageSkeleton
      main={[
        { hue: 'neutral', icon: AlignLeft, shape: 'form', rows: 3 },
        { hue: 'invoice', icon: ImageIcon, shape: 'media', rows: 2 },
        { hue: 'items', icon: Boxes, shape: 'form', rows: 4 },
      ]}
      rail={[
        { hue: 'delivery', icon: Globe, rows: 3 },
        { hue: 'neutral', icon: Tag, shape: 'form', rows: 3 },
      ]}
    />
  ),
  // A skeleton needs no minimum time on screen (the router's default holds it 500 ms).
  pendingMinMs: 0,
  component: function ProductEditRoute() {
    const { productId } = Route.useParams();
    return <ProductEditorPage productId={productId} />;
  },
});
