import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import {
  CustomerPage,
  CustomerPendingPage,
  customersMessages,
  customerQuery,
} from '../features/customers';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/customers/$customerId')({
  staticData: { title: customersMessages.title },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'customers:read', customersMessages.title),
  // A cached customer (preloaded on hover) opens at once; the page refetches it when it mounts.
  loader: ({ context, params }) =>
    context.queryClient.query({
      ...customerQuery(context.api, context.environmentId, params.customerId),
      staleTime: 'static',
    }),
  preloadStaleTime: 0,
  pendingComponent: CustomerPendingPage,
  pendingMinMs: 0,
  component: CustomerPage,
});
