import { createFileRoute, redirect } from '@tanstack/react-router';
import { defaultEnvironment, switchTargetsQuery } from '../features/dashboard';

/** `/` opens the first organization: its only store when there is one, else the org dashboard. Without one, onboarding (F02 §12.1). */
export const Route = createFileRoute('/')({
  beforeLoad: async ({ context }) => {
    const targets = await context.queryClient.query(switchTargetsQuery(context.api));
    const organization = targets.organizations[0];
    if (!organization) throw redirect({ to: '/onboarding/organization' });
    const stores = targets.stores.filter((store) => store.organization_id === organization.id);
    const store = stores.length === 1 ? stores[0] : undefined;
    const environment = store ? defaultEnvironment(targets, store.id) : undefined;
    if (store && environment) {
      throw redirect({
        to: '/$orgSlug/$storeSlug/$envSlug',
        params: { orgSlug: organization.slug, storeSlug: store.slug, envSlug: environment.slug },
      });
    }
    throw redirect({ to: '/o/$orgSlug', params: { orgSlug: organization.slug } });
  },
});
