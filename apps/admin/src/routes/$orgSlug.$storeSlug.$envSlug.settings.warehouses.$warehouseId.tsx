import { createFileRoute } from '@tanstack/react-router';
import { requirePermission } from '../app/require-permission';
import { DetailPageSkeleton } from '../shared/detail';
import { WarehousePage, warehouseQuery, warehousesMessages } from '../features/warehouses';

export const Route = createFileRoute(
  '/$orgSlug/$storeSlug/$envSlug/settings/warehouses/$warehouseId',
)({
  staticData: { title: warehousesMessages.title },
  beforeLoad: ({ context }) =>
    requirePermission(context, 'warehouses:read', warehousesMessages.title),
  loader: ({ context, params }) =>
    context.queryClient.query(
      warehouseQuery(context.api, context.environmentId, params.warehouseId),
    ),
  pendingComponent: () => (
    <DetailPageSkeleton
      main={[
        { shape: 'form', rows: 6 },
        { shape: 'form', rows: 3 },
      ]}
      rail={[]}
    />
  ),
  // A skeleton needs no minimum time on screen (the router's default holds it 500 ms).
  pendingMinMs: 0,
  component: WarehousePage,
});
