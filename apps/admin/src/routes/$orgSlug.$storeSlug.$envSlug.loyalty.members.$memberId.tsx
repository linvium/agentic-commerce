import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import {
  LoyaltyMemberPage,
  LoyaltyMemberPendingPage,
  loyaltyMemberQuery,
  loyaltyMessages,
} from '../features/loyalty';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/loyalty/members/$memberId')({
  staticData: { title: loyaltyMessages.title },
  beforeLoad: ({ context }) => requirePermission(context, 'loyalty:read', loyaltyMessages.title),
  loader: ({ context, params }) =>
    context.queryClient.query(
      loyaltyMemberQuery(context.api, context.environmentId, params.memberId),
    ),
  component: LoyaltyMemberPage,
  pendingComponent: LoyaltyMemberPendingPage,
  // FE-52: the skeleton shows at once and leaves as soon as the data is here.
  pendingMs: 0,
  pendingMinMs: 0,
});
