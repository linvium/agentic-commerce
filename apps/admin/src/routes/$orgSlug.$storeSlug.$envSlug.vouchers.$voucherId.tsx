import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import {
  VoucherPage,
  VoucherPendingPage,
  voucherMessages,
  voucherQuery,
  voucherSearchSchema,
} from '../features/discounts';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/vouchers/$voucherId')({
  validateSearch: voucherSearchSchema,
  staticData: { title: voucherMessages.title },
  beforeLoad: ({ context }) => requirePermission(context, 'discounts:read', voucherMessages.title),
  // A cached record (preloaded on hover) opens at once; the page refetches it when it mounts.
  loader: ({ context, params }) =>
    context.queryClient.query({
      ...voucherQuery(context.api, context.environmentId, params.voucherId),
      staleTime: 'static',
    }),
  preloadStaleTime: 0,
  pendingComponent: VoucherPendingPage,
  pendingMinMs: 0,
  component: VoucherPage,
});
