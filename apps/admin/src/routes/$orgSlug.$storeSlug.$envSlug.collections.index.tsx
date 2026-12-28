import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import { CollectionsPage, collectionsMessages, collectionsList } from '../features/collections';
import { ListPageSkeleton, listSearchSchema } from '../shared/list';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/collections/')({
  validateSearch: listSearchSchema,
  staticData: { title: collectionsMessages.title },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'collections:read', collectionsMessages.title),
  pendingComponent: () => <ListPageSkeleton definition={collectionsList} />,
  component: CollectionsPage,
});
