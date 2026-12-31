import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import { maintenanceMessages, MaintenanceSettingsPage } from '../features/maintenance';

export const Route = createFileRoute('/$orgSlug/$storeSlug/$envSlug/settings/maintenance')({
  staticData: { title: maintenanceMessages.title },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'org.environments:write', maintenanceMessages.title),
  component: MaintenanceSettingsPage,
});
