import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { useT } from '../../../shared/i18n';
import { SettingsPageBody } from '../../../shared/settings';
import { PageHeader, useFailureToast, useToast } from '../../../shared/ui';
import { can, dashboardContextQuery } from '../../dashboard';
import { refreshStatus, setMaintenance } from '../api/queries';
import { MaintenanceForm, type Notice } from '../components/maintenance-form';
import { maintenanceMessages as m } from '../lib/messages';

const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

/** `Settings › Close the shop` (F02 §12.9, BR-F02-57). */
export function MaintenanceSettingsPage() {
  const t = useT();
  const toast = useToast();
  const failed = useFailureToast();
  const queryClient = useQueryClient();
  const { orgSlug } = storeRoute.useParams();
  const { environmentId } = storeRoute.useRouteContext();
  const { api } = useRouter().options.context;
  const { data: context } = useSuspenseQuery(dashboardContextQuery(api, environmentId));
  const { environment, permissions, store_settings: store } = context;
  const { maintenance } = environment;
  const writable =
    can(permissions, 'org.environments:write') &&
    (environment.type !== 'production' || can(permissions, 'org.environments:manage_production'));

  const change = useMutation({
    mutationFn: (notice: Notice | null) =>
      setMaintenance(api, orgSlug, {
        id: environmentId,
        enabled: notice !== null,
        ...notice,
      }),
    onSuccess: async (_saved, notice) => {
      await refreshStatus(queryClient, api, environmentId);
      const done =
        notice === null ? m.actions.opened : maintenance ? m.actions.saved : m.actions.closed;
      toast.show({ message: t(done) });
    },
    onError: (error) => {
      failed(error);
      // Somebody else may have closed or opened it meanwhile.
      void refreshStatus(queryClient, api, environmentId);
    },
  });

  return (
    <>
      <PageHeader title={t(m.title)} />
      <SettingsPageBody>
        {writable ? null : (
          <p className="bg-info-bg text-info-fg rounded-md px-3 py-2 text-sm">{t(m.readOnly)}</p>
        )}
        <MaintenanceForm
          // A saved change starts the form again; a refetch of the same state keeps unsaved text.
          key={JSON.stringify([
            maintenance === null,
            maintenance?.message,
            maintenance?.expected_end_at,
          ])}
          storeName={store.store_name}
          timeZone={store.timezone}
          maintenance={maintenance}
          writable={writable}
          saving={change.isPending}
          onClose={change.mutate}
          onOpen={() => {
            change.mutate(null);
          }}
        />
      </SettingsPageBody>
    </>
  );
}
