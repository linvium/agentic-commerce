import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import {
  ProductTypesPage,
  productTypesMessages,
  productTypesList,
} from '../features/product-types';
import { ListPageSkeleton, listSearchSchema } from '../shared/list';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/product-types/')({
  validateSearch: listSearchSchema,
  staticData: { title: productTypesMessages.title },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'product_types:read', productTypesMessages.title),
  pendingComponent: () => <ListPageSkeleton definition={productTypesList} />,
  component: ProductTypesPage,
});
