import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { requireOrgPermission } from '../app/require-org-permission';
import { CreateStorePage, orgLayoutMessages } from '../features/organizations';

export const Route = createFileRoute('/o/$orgSlug/stores/new')({
  validateSearch: z.object({ store: z.string().max(64).optional() }),
  beforeLoad: ({ context, params }) =>
    requireOrgPermission(
      context,
      params.orgSlug,
      'org.stores:write',
      orgLayoutMessages.pages.storeNew,
    ),
  component: CreateStorePage,
});
