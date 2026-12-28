import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { requirePermission } from '../app/require-permission';
import { DetailPageSkeleton } from '../shared/detail';
import { AttributePage, attributeQuery, attributesMessages } from '../features/attributes';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/attributes/$attributeId')({
  validateSearch: z.object({
    tab: z.enum(['general', 'values', 'usage', 'translations', 'metadata']).optional(),
  }),
  staticData: { title: attributesMessages.title },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'attributes:read', attributesMessages.title),
  loader: ({ context, params }) =>
    context.queryClient.query(
      attributeQuery(context.api, context.environmentId, params.attributeId),
    ),
  pendingComponent: () => (
    <DetailPageSkeleton main={[{ shape: 'form', rows: 6 }]} rail={[{ rows: 3 }]} />
  ),
  // A skeleton needs no minimum time on screen (the router's default holds it 500 ms).
  pendingMinMs: 0,
  component: AttributePage,
});
