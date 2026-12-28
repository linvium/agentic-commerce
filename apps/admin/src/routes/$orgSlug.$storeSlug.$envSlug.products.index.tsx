import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import { ProductsPage, productMessages, productsList } from '../features/products';
import { ListPageSkeleton, listSearchSchema } from '../shared/list';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/products/')({
  validateSearch: listSearchSchema,
  staticData: { title: productMessages.title },
  beforeLoad: ({ context }) => requirePermission(context, 'products:read', productMessages.title),
  pendingComponent: () => <ListPageSkeleton definition={productsList} />,
  component: ProductsPage,
});
