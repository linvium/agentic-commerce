import { useQuery } from '@tanstack/react-query';
import { useRouter, getRouteApi } from '@tanstack/react-router';
import { ArrowLeftRight, Boxes, History, Lock, ShoppingBag, Truck, Warehouse } from 'lucide-react';
import { useState } from 'react';
import {
  KeyValue,
  KeyValueList,
  SectionCard,
  SheetSkeleton,
  Timeline,
  TimelineEntry,
  TimelineRowsShape,
} from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import { ErrorPanel, Sheet, Tabs, TabsList, TabsTrigger } from '../../../shared/ui';
import { stockDetailQuery, stockMovementsQuery } from '../api/queries';
import { inventoryMessages as m } from '../lib/messages';

const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

const TABS = ['overview', 'allocations', 'reservations', 'movements', 'incoming'] as const;
type Tab = (typeof TABS)[number];

const TAB_LABEL = {
  overview: m.drawer.overview,
  allocations: m.drawer.allocations,
  reservations: m.drawer.reservations,
  movements: m.drawer.movements,
  incoming: m.drawer.incoming,
} as const;

type Props = { stockId: string | null; onClose: () => void };

/** F10 §12.4 B: the row drawer of the stock list (quantities, allocations, reservations, movements, incoming). */
export function StockDrawer({ stockId, onClose }: Props) {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const { environmentId } = storeRoute.useRouteContext();
  const { api } = router.options.context;
  const [tab, setTab] = useState<Tab>('overview');
  const detail = useQuery({
    ...stockDetailQuery(api, environmentId, stockId ?? ''),
    enabled: stockId !== null,
  });
  const movements = useQuery({
    ...stockMovementsQuery(api, environmentId, stockId ?? ''),
    enabled: stockId !== null && tab === 'movements',
  });
  const stock = detail.data;
  const movementItems = movements.data?.items ?? [];
  const title =
    stock === undefined
      ? t(m.drawer.overview)
      : t(m.drawer.title, {
          sku: stock.variant.sku ?? stock.variant.id,
          warehouse: stock.warehouse.name,
        });

  return (
    <Sheet
      open={stockId !== null}
      onOpenChange={(open) => {
        if (!open) {
          setTab('overview');
          onClose();
        }
      }}
      title={title}
      size="md"
    >
      <Tabs
        value={tab}
        onValueChange={(value) => {
          setTab(value as Tab);
        }}
      >
        <TabsList>
          {TABS.map((key) => (
            <TabsTrigger key={key} value={key}>
              {t(TAB_LABEL[key])}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {detail.isError && stock === undefined ? (
        <ErrorPanel error={detail.error} onRetry={() => void detail.refetch()} />
      ) : null}
      {detail.isPending ? (
        <div className="mt-4">
          <SheetSkeleton />
        </div>
      ) : null}
      {stock === undefined ? null : (
        <div className="mt-4 flex flex-col gap-4">
          {tab === 'overview' ? (
            <>
              <SectionCard hue="items" icon={Boxes} title={t(m.drawer.quantities)}>
                <KeyValueList>
                  <KeyValue label={t(m.drawer.onHand)} mono>
                    {stock.quantity_on_hand}
                  </KeyValue>
                  <KeyValue label={t(m.drawer.allocated)} mono>
                    {stock.quantity_allocated}
                  </KeyValue>
                  <KeyValue label={t(m.drawer.reserved)} mono>
                    {stock.quantity_reserved}
                  </KeyValue>
                  <KeyValue label={t(m.drawer.sellable)} mono>
                    {stock.quantity_sellable}
                  </KeyValue>
                  <KeyValue label={t(m.drawer.available)} mono strong>
                    {stock.quantity_available}
                  </KeyValue>
                </KeyValueList>
              </SectionCard>
              <SectionCard hue="delivery" icon={Warehouse} title={t(m.drawer.shelf)}>
                <KeyValueList>
                  <KeyValue label={t(m.drawer.safetyStock)} mono>
                    {stock.safety_stock}
                  </KeyValue>
                  <KeyValue label={t(m.drawer.reorderPoint)} mono>
                    {stock.reorder_point ?? '—'}
                  </KeyValue>
                  <KeyValue label={t(m.drawer.binLocation)} mono>
                    {stock.bin_location ?? '—'}
                  </KeyValue>
                </KeyValueList>
              </SectionCard>
            </>
          ) : null}
          {tab === 'allocations' ? (
            <SectionCard hue="items" icon={ShoppingBag} title={t(m.drawer.allocations)}>
              <p className="px-4 py-3">
                {t(m.drawer.allocationSummary, {
                  count: String(stock.allocations.count),
                  quantity: String(stock.allocations.quantity),
                  backordered: String(stock.allocations.quantity_backordered),
                })}
              </p>
            </SectionCard>
          ) : null}
          {tab === 'reservations' ? (
            <SectionCard hue="items" icon={Lock} title={t(m.drawer.reservations)}>
              <p className="px-4 py-3">
                {t(m.drawer.reservationSummary, {
                  count: String(stock.reservations.count),
                  quantity: String(stock.reservations.quantity),
                })}
              </p>
            </SectionCard>
          ) : null}
          {tab === 'movements' ? (
            <SectionCard
              hue="neutral"
              icon={History}
              title={t(m.drawer.movements)}
              loading={movements.isPending}
              skeleton={<TimelineRowsShape rows={4} />}
            >
              {movementItems.length === 0 ? (
                <p className="text-muted-fg px-4 py-3">{t(m.drawer.noMovements)}</p>
              ) : (
                <Timeline label={t(m.drawer.movements)}>
                  {movementItems.map((item, index) => (
                    <TimelineEntry
                      key={item.id}
                      icon={ArrowLeftRight}
                      hue="neutral"
                      title={t(m.drawer.movementLine, {
                        reason: item.reason,
                        delta: String(item.on_hand_delta),
                        after: String(item.on_hand_after),
                      })}
                      time={format.dateTime(item.occurred_at)}
                      dateTime={item.occurred_at}
                      last={index === movementItems.length - 1}
                    />
                  ))}
                </Timeline>
              )}
            </SectionCard>
          ) : null}
          {tab === 'incoming' ? (
            <SectionCard hue="delivery" icon={Truck} title={t(m.drawer.incoming)}>
              <p className="px-4 py-3">
                {stock.quantity_incoming === 0
                  ? t(m.drawer.noIncoming)
                  : t(m.drawer.incomingQuantity, { quantity: String(stock.quantity_incoming) })}
              </p>
            </SectionCard>
          ) : null}
        </div>
      )}
    </Sheet>
  );
}
