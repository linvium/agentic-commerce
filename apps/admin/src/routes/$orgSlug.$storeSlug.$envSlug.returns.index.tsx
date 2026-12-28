import { createFileRoute } from '@tanstack/react-router';
import { shellMessages } from '../app/messages';
import { requirePermission } from '../app/require-permission';
import { ReturnsPage, returnsList } from '../features/orders';
import { ListPageSkeleton, listSearchSchema } from '../shared/list';

/** F18 §12.5 the returns list; list state in the URL (F25 8.2). */
export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/returns/')({
  validateSearch: listSearchSchema,
  staticData: { title: shellMessages.pages.returnsTitle },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'returns:read', shellMessages.pages.returnsTitle),
  pendingComponent: () => <ListPageSkeleton definition={returnsList} />,
  component: ReturnsPage,
});
