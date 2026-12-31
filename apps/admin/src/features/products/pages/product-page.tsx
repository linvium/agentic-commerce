import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { can, dashboardContextQuery } from '../../dashboard';
import { DetailPageBody } from '../../../shared/detail';
import { HistoryPanel } from '../../../shared/form';
import { useFormat, useT } from '../../../shared/i18n';
import { LayoutUsesCard } from '../../../shared/layout-uses';
import { Button, PageHeader, StatusBadge, SurfaceCanvas } from '../../../shared/ui';
import { productQuery } from '../api/queries';
import { MediaDescription } from '../components/detail/media-description';
import { Performance, SalesChart } from '../components/detail/performance';
import {
  AvailabilitySummary,
  HistorySummary,
  OrganizationSummary,
  PriceSummary,
  ReadinessSummary,
} from '../components/detail/rail-cards';
import { RecentOrders } from '../components/detail/recent-orders';
import { VariantsTable } from '../components/detail/variants-table';
import { useProductActions } from '../components/product-actions';
import { ReadinessBadge } from '../components/readiness';
import { useOrganizationNames } from '../hooks/use-organization-names';
import { useProductStock } from '../hooks/use-product-stock';
import { productMessages as m } from '../lib/messages';
import { readinessIssues } from '../lib/readiness';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug/products/$productId/');
const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

const TONE = { draft: 'neutral', active: 'ok', archived: 'warn' } as const;

/**
 * The product page: read-only, with Edit as its one primary action. Performance, the sales chart,
 * the sold figures and recent orders are sample data (`lib/sample-statistics`).
 */
export function ProductPage() {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { productId, orgSlug, storeSlug, envSlug } = route.useParams();
  const { environmentId } = storeRoute.useRouteContext();
  const { api } = router.options.context;
  const client = { ...api, environmentId };
  const base = `/${orgSlug}/${storeSlug}/${envSlug}`;
  const listHref = `${base}/products`;
  const editHref = `${listHref}/${productId}/edit`;
  const key = productQuery(api, environmentId, productId).queryKey;
  const { data: product } = useSuspenseQuery(productQuery(api, environmentId, productId));
  const { data: dashboard } = useSuspenseQuery(dashboardContextQuery(api, environmentId));
  const permissions = dashboard.permissions;
  const canWrite = can(permissions, 'products:write');
  const { channels } = dashboard;
  const channelName = (id: string) => channels.find((item) => item.id === id)?.name ?? id;
  const currency = product.channel_listings[0]?.currency ?? channels[0]?.currency ?? 'EUR';
  const stock = useProductStock(api, environmentId, product, can(permissions, 'inventory:read'));
  const names = useOrganizationNames(api, environmentId, product, permissions);
  const issues = readinessIssues(product);
  const [history, setHistory] = useState(false);
  const open = (href: string) => {
    void router.navigate({ href });
  };
  const actions = useProductActions({
    client,
    product,
    base,
    canWrite,
    canPublish: can(permissions, 'products:publish'),
    canDelete: can(permissions, 'products:delete'),
    canAdjustStock: can(permissions, 'inventory:adjust'),
    lifecycleInMenu: true,
    onChanged: (next) => {
      queryClient.setQueryData(key, next);
      void queryClient.invalidateQueries({ queryKey: ['product.list'] });
    },
    onOpen: open,
    onHistory: () => {
      setHistory(true);
    },
  });

  return (
    <SurfaceCanvas>
      <PageHeader
        title={product.name}
        back={{
          label: t(m.title),
          href: listHref,
          onBack: () => {
            open(listHref);
          },
        }}
        actions={
          <>
            {actions.menu}
            {canWrite ? (
              <Button asChild variant="primary">
                <a
                  href={editHref}
                  onClick={(event) => {
                    if (event.button !== 0 || event.metaKey || event.ctrlKey) return;
                    event.preventDefault();
                    open(editHref);
                  }}
                >
                  <Pencil aria-hidden="true" className="size-3.5" />
                  {t(m.page.edit)}
                </a>
              </Button>
            ) : null}
          </>
        }
      >
        <span className="text-muted-fg">
          {t(m.page.subtitle, {
            type: product.product_type.name,
            count: product.variants.length,
          })}
        </span>
        <StatusBadge tone={TONE[product.status]}>{t(m.status[product.status])}</StatusBadge>
        <ReadinessBadge issues={issues} />
      </PageHeader>
      <DetailPageBody
        top={
          <>
            {actions.notices}
            <Performance currency={currency} stock={stock.stock} stockPending={stock.pending} />
          </>
        }
        main={
          <>
            <SalesChart />
            <VariantsTable product={product} channels={channels} stock={stock.stock} />
            <RecentOrders product={product} currency={currency} />
            <MediaDescription client={api} environmentId={environmentId} product={product} />
          </>
        }
        rail={
          <>
            <AvailabilitySummary product={product} channels={channels} />
            <PriceSummary product={product} channels={channels} />
            <OrganizationSummary product={product} names={names} />
            <LayoutUsesCard client={client} id={product.id} />
            <ReadinessSummary
              issues={issues}
              channelName={channelName}
              onFix={
                canWrite
                  ? () => {
                      open(editHref);
                    }
                  : undefined
              }
            />
            <HistorySummary
              product={product}
              onOpen={() => {
                setHistory(true);
              }}
            />
          </>
        }
      />
      {actions.dialogs}
      <HistoryPanel
        open={history}
        onOpenChange={setHistory}
        api={client}
        entityType="product"
        entityId={product.id}
        formatTime={(iso) => format.dateTime(iso)}
      />
    </SurfaceCanvas>
  );
}
