import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import { TagsPage, tagsMessages, tagsList } from '../features/tags';
import { ListPageSkeleton, listSearchSchema } from '../shared/list';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/tags/')({
  validateSearch: listSearchSchema,
  staticData: { title: tagsMessages.title },
  beforeLoad: ({ context }) => requirePermission(context, 'tags:read', tagsMessages.title),
  pendingComponent: () => <ListPageSkeleton definition={tagsList} />,
  component: TagsPage,
});
