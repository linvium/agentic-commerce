import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import { DuplicatesPage, mergeMessages } from '../features/customers';

/** F14 §12.3 pairs of customers who look like the same person. */
export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/customers/duplicates')({
  staticData: { title: mergeMessages.page.title },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'customers:read', mergeMessages.page.title),
  component: DuplicatesPage,
});
