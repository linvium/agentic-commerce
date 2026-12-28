import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { requirePermission } from '../app/require-permission';
import { ProductsPage, productMessages, productsList } from '../features/products';
import { ListPageSkeleton, listSearchSchema } from '../shared/list';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/products/')({
  validateSearch: listSearchSchema.extend({
    /** The product whose quick view is open, so the view can be shared. */
    product: z.string().optional(),
  }),
  staticData: { title: productMessages.title },
  beforeLoad: ({ context }) => requirePermission(context, 'products:read', productMessages.title),
  pendingComponent: () => <ListPageSkeleton definition={productsList} />,
  component: ProductsPage,
});
