import { createFileRoute } from '@tanstack/react-router';
import { shellMessages } from '../app/messages';
import { requirePermission } from '../app/require-permission';
import { OrderPage, OrderPendingPage, orderQuery } from '../features/orders';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/orders/$orderId')({
  staticData: { title: shellMessages.pages.ordersTitle },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'orders:read', shellMessages.pages.ordersTitle),
  // A cached order (preloaded on hover) opens at once; the page refetches it when it mounts.
  loader: ({ context, params }) =>
    context.queryClient.query({
      ...orderQuery(context.api, context.environmentId, params.orderId),
      staleTime: 'static',
    }),
  // TanStack Query owns freshness: every preload runs the loader, which asks the cache.
  preloadStaleTime: 0,
  pendingComponent: OrderPendingPage,
  // A skeleton needs no minimum time on screen (the router's default holds it 500 ms).
  pendingMinMs: 0,
  component: OrderPage,
});
