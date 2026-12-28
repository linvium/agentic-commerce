import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import { BrandsPage, brandsMessages, brandsList } from '../features/brands';
import { ListPageSkeleton, listSearchSchema } from '../shared/list';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/brands/')({
  validateSearch: listSearchSchema,
  staticData: { title: brandsMessages.title },
  beforeLoad: ({ context }) => requirePermission(context, 'brands:read', brandsMessages.title),
  pendingComponent: () => <ListPageSkeleton definition={brandsList} />,
  component: BrandsPage,
});
