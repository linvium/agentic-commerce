import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import {
  ProductPage,
  ProductPendingPage,
  productMessages,
  productQuery,
} from '../features/products';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/products/$productId/')({
  staticData: { title: productMessages.title },
  beforeLoad: ({ context }) => requirePermission(context, 'products:read', productMessages.title),
  // A cached product (preloaded on hover) opens at once; the page refetches it when it mounts.
  loader: ({ context, params }) =>
    context.queryClient.query({
      ...productQuery(context.api, context.environmentId, params.productId),
      staleTime: 'static',
    }),
  // TanStack Query owns freshness: every preload runs the loader, which asks the cache.
  preloadStaleTime: 0,
  pendingComponent: ProductPendingPage,
  // A skeleton needs no minimum time on screen (the router's default holds it 500 ms).
  pendingMinMs: 0,
  component: ProductPage,
});
