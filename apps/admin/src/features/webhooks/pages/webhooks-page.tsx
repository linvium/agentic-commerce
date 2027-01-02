import { getRouteApi, useRouter } from '@tanstack/react-router';
import { ListPage } from '../../../shared/list';
import { useEnvironment } from '../hooks/use-environment';
import { webhooksList } from '../lib/webhooks-list';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug/settings/developers/webhooks/');

/** `Settings › Webhooks` (F04 §12.3). */
export function WebhooksPage() {
  const router = useRouter();
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { environmentId, dashboard, base } = useEnvironment();
  return (
    <ListPage
      definition={webhooksList}
      search={search}
      onSearchChange={(patch) => {
        void navigate({ search: (previous) => ({ ...previous, ...patch }) });
      }}
      environmentId={environmentId}
      environmentType={dashboard.environment.type}
      base={base}
      formatting={{
        locale: dashboard.i18n.formatting_locale,
        timeZone: dashboard.store_settings.timezone,
      }}
      onOpen={(href) => {
        router.history.push(href);
      }}
    />
  );
}
