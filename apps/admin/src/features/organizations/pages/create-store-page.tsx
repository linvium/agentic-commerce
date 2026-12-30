import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { useT } from '../../../shared/i18n';
import { useOrg } from '../../../shared/org-access';
import { SettingsPageBody } from '../../../shared/settings';
import { ErrorPanel, PageHeader } from '../../../shared/ui';
import { createStore, newStoreQuery } from '../api/queries';
import { CreateStoreForm } from '../components/create-store-form';
import { StoreProgress } from '../components/store-progress';
import { orgLayoutMessages } from '../layout-messages';

const route = getRouteApi('/o/$orgSlug/stores/new');

/**
 * `/o/{org}/stores/new` (F02 12.4): the details, then the environments getting ready. The new store
 * is in the URL (`?store=`), so a refresh keeps the progress.
 */
export function CreateStorePage() {
  const t = useT();
  const queryClient = useQueryClient();
  const { orgSlug } = route.useParams();
  const { store: created } = route.useSearch();
  const navigate = route.useNavigate();
  const { api } = useOrg(orgSlug);
  const store = useQuery({
    ...newStoreQuery(api, queryClient, created ?? ''),
    enabled: created !== undefined,
  });
  const create = useMutation({
    mutationFn: (input: Parameters<typeof createStore>[1]) => createStore(api, input),
    onSuccess: (result) => navigate({ search: { store: result.store.id }, replace: true }),
  });

  return (
    <>
      <PageHeader title={t(orgLayoutMessages.pages.storeNew)} />
      <SettingsPageBody>
        {created === undefined ? (
          <CreateStoreForm
            error={create.error}
            pending={create.isPending}
            onSubmit={(values) => {
              create.mutate(values);
            }}
          />
        ) : store.data ? (
          <StoreProgress orgSlug={orgSlug} store={store.data} />
        ) : store.error ? (
          <ErrorPanel error={store.error} onRetry={() => void store.refetch()} />
        ) : null}
      </SettingsPageBody>
    </>
  );
}
