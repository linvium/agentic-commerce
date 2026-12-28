import type { ApiClientOptions } from '@commerce/api-client';
import type { LabelParcel, Shipment, ShipmentLabel } from '@commerce/contracts';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { FileText, Package, Truck } from 'lucide-react';
import { KeyValue, KeyValueList, SectionCard, SheetSkeleton } from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import { Button, ErrorPanel, Sheet } from '../../../shared/ui';
import { shipmentLabelQuery, shipmentQuery } from '../api/queries';
import { shipmentMessages as m } from '../lib/shipment-messages';
import { FINISHED } from '../lib/tracking-status';
import { LabelRow } from './fulfillment-labels';
import { ShipmentTracking } from './shipment-cells';
import { TrackingNumber, TrackingTimeline } from './tracking-timeline';

type Client = ApiClientOptions & { environmentId: string };

const textOf = (value: unknown) => (typeof value === 'string' ? value : '');

/** Name, street and city of the address the label was bought for. */
function recipientOf(label: ShipmentLabel): string {
  const address = label.recipient_address;
  return [
    [address['first_name'], address['last_name']].map(textOf).join(' ').trim(),
    textOf(address['street_address_1']),
    [address['postal_code'], address['city']].map(textOf).join(' ').trim(),
  ]
    .filter((part) => part !== '')
    .join(', ');
}

function Parcels({ parcels }: { parcels: readonly LabelParcel[] }) {
  const t = useT();
  const format = useFormat();
  return (
    <SectionCard hue="items" icon={Package} title={t(m.sheet.parcels)}>
      <KeyValueList>
        {parcels.map((parcel) => (
          <KeyValue
            key={parcel.index}
            label={
              parcel.tracking_number
                ? t(m.sheet.parcelNumber, {
                    index: parcel.index + 1,
                    number: parcel.tracking_number,
                  })
                : t(m.sheet.parcel, { index: parcel.index + 1 })
            }
            mono
          >
            {t(m.sheet.weight, { kg: format.number(parcel.weight_grams / 1000) })}
          </KeyValue>
        ))}
      </KeyValueList>
    </SectionCard>
  );
}

function ShipmentDetails({
  client,
  shipment,
  canTrack,
  canManageLabels,
}: {
  client: Client;
  shipment: Shipment;
  canTrack: boolean;
  canManageLabels: boolean;
}) {
  const t = useT();
  const format = useFormat();
  const found = useQuery({
    ...shipmentLabelQuery(client, client.environmentId, shipment.id),
    enabled: shipment.kind === 'label',
  });
  const label = found.data;
  const open =
    (shipment.kind === 'manual' || shipment.label_status === 'purchased') &&
    shipment.tracking_status !== 'delivered';
  return (
    <div className="flex flex-col gap-4">
      <SectionCard
        hue="delivery"
        icon={Truck}
        title={t(m.sheet.shipment)}
        aside={<ShipmentTracking shipment={shipment} />}
      >
        <div className="px-4 pt-3">
          <TrackingNumber number={shipment.tracking_number} url={shipment.tracking_url} />
        </div>
        <KeyValueList>
          {shipment.fulfillment ? (
            <KeyValue label={t(m.columns.fulfillment)} mono>
              {shipment.fulfillment.number}
            </KeyValue>
          ) : null}
          {shipment.carrier ? (
            <KeyValue label={t(m.columns.carrier)}>{shipment.carrier}</KeyValue>
          ) : null}
          {shipment.service_name ? (
            <KeyValue label={t(m.columns.service)}>{shipment.service_name}</KeyValue>
          ) : null}
          <KeyValue label={t(m.columns.lastUpdate)}>
            {format.dateTime(shipment.last_update_at)}
          </KeyValue>
          {shipment.estimated_delivery_on ? (
            <KeyValue label={t(m.columns.estimated)}>
              {format.date(shipment.estimated_delivery_on)}
            </KeyValue>
          ) : null}
          {shipment.delivered_at ? (
            <KeyValue label={t(m.columns.delivered)}>
              {format.dateTime(shipment.delivered_at)}
            </KeyValue>
          ) : null}
          {label ? <KeyValue label={t(m.sheet.recipient)}>{recipientOf(label)}</KeyValue> : null}
          {label?.cod_amount && label.cost ? (
            <KeyValue label={t(m.sheet.cod)} mono>
              {format.money(label.cod_amount, label.cost.currency)}
            </KeyValue>
          ) : null}
        </KeyValueList>
        <div className="border-border border-t px-4 py-3">
          <Button asChild>
            <Link
              from="/$orgSlug/$storeSlug/$envSlug/shipments"
              to="/$orgSlug/$storeSlug/$envSlug/orders/$orderId"
              params={{ orderId: shipment.order.id }}
            >
              {t(m.sheet.openOrder)}
            </Link>
          </Button>
        </div>
      </SectionCard>
      {shipment.kind === 'label' && found.isPending ? (
        <SectionCard hue="invoice" icon={FileText} title={t(m.sheet.label)} loading />
      ) : label ? (
        <SectionCard hue="invoice" icon={FileText} title={t(m.sheet.label)}>
          <ul className="px-4 py-3 [&>li]:border-t-0 [&>li]:pt-0">
            <LabelRow client={client} label={label} canManage={canManageLabels} />
          </ul>
        </SectionCard>
      ) : null}
      {label && label.parcels.length > 0 ? <Parcels parcels={label.parcels} /> : null}
      <TrackingTimeline
        client={client}
        target={
          shipment.kind === 'label' ? { label_id: shipment.id } : { fulfillment_id: shipment.id }
        }
        canRefresh={
          shipment.label_status === 'purchased' &&
          !(shipment.tracking_status && FINISHED.has(shipment.tracking_status))
        }
        canAdd={canTrack ? open : false}
      />
    </div>
  );
}

/** §12.10 the sheet of a shipment: facts, label actions, parcels and the tracking timeline. */
export function ShipmentSheet({
  client,
  id,
  canTrack,
  canManageLabels,
  onClose,
}: {
  client: Client;
  id: string;
  canTrack: boolean;
  canManageLabels: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const found = useQuery(shipmentQuery(client, client.environmentId, id));
  const shipment = found.data?.items[0];
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="md"
      title={
        shipment ? t(m.sheet.title, { number: shipment.order.number ?? '' }) : t(m.timeline.sheet)
      }
    >
      {found.isError ? (
        <ErrorPanel
          error={found.error}
          onRetry={() => {
            void found.refetch();
          }}
        />
      ) : null}
      {found.isPending ? <SheetSkeleton /> : null}
      {shipment ? (
        <ShipmentDetails
          client={client}
          shipment={shipment}
          canTrack={canTrack}
          canManageLabels={canManageLabels}
        />
      ) : found.isSuccess ? (
        <p className="text-sm">{t(m.sheet.notFound)}</p>
      ) : null}
    </Sheet>
  );
}
