import { createFileRoute } from '@tanstack/react-router';
import { shellMessages } from '../app/messages';
import { requirePermission } from '../app/require-permission';
import { DraftsPage, draftsList } from '../features/orders';
import { ListPageSkeleton, listSearchSchema } from '../shared/list';

/** F18 §12.6 the draft orders list; list state in the URL (F25 8.2). */
export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/draft-orders/')({
  validateSearch: listSearchSchema,
  staticData: { title: shellMessages.pages.draftOrdersTitle },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'draft_orders:read', shellMessages.pages.draftOrdersTitle),
  pendingComponent: () => <ListPageSkeleton definition={draftsList} />,
  component: DraftsPage,
});
