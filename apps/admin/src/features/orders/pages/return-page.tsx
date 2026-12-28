import { useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, Link, useRouter } from '@tanstack/react-router';
import {
  Banknote,
  MessageSquare,
  ShoppingBag,
  StickyNote,
  Truck,
  Undo2,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { can, dashboardContextQuery } from '../../dashboard';
import {
  Chip,
  DetailPageBody,
  KeyValue,
  KeyValueList,
  QuantityBadge,
  SectionCard,
} from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import { Button, PageHeader, StatusBadge, SurfaceCanvas } from '../../../shared/ui';
import { returnQuery } from '../api/queries';
import { ReturnActions } from '../components/return-actions';
import { ReturnLinesDialog } from '../components/return-lines-dialog';
import { ReturnPhotos } from '../components/return-photos';
import { ReturnProgress } from '../components/return-progress';
import { isOpenReturn, ReturnResolution } from '../components/return-resolution';
import { returnMessages as m } from '../lib/return-messages';
import { RETURN_STATUS } from '../lib/returns-list';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug/returns/$returnId');
const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

const times = (quantity: number) => `${String(quantity)}×`;

/**
 * The return detail (§12.5): progress, lines with their quantities and the notes, and beside them
 * the resolution, the amounts and how the items come back; the status actions in the header.
 */
export function ReturnPage() {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const params = route.useParams();
  const { environmentId } = storeRoute.useRouteContext();
  const { api } = router.options.context;
  const client = { ...api, environmentId };
  const { data: item } = useSuspenseQuery(returnQuery(api, environmentId, params.returnId));
  const { data: dashboard } = useSuspenseQuery(dashboardContextQuery(api, environmentId));
  const [changing, setChanging] = useState(false);
  const writable = can(dashboard.permissions, 'returns:write') && isOpenReturn(item);
  const cancellation =
    item.cancellation_reason === 'customer_request' ||
    item.cancellation_reason === 'deadline_passed'
      ? t(m.detail.cancelledBy[item.cancellation_reason])
      : item.cancellation_reason;
  const money = (amount: string) => format.money(amount, item.currency);
  const status = RETURN_STATUS[item.status];
  const orderParams = {
    orgSlug: params.orgSlug,
    storeSlug: params.storeSlug,
    envSlug: params.envSlug,
  };
  const listHref = `/${params.orgSlug}/${params.storeSlug}/${params.envSlug}/returns`;
  const units = item.lines.reduce((sum, line) => sum + line.quantity_requested, 0);

  return (
    <SurfaceCanvas>
      <PageHeader
        title={t(m.detail.heading, { number: item.number })}
        back={{
          label: t(m.title),
          href: listHref,
          onBack: () => {
            void router.navigate({ href: listHref });
          },
        }}
        actions={
          <ReturnActions
            client={client}
            item={item}
            permissions={{
              approve: can(dashboard.permissions, 'returns:approve'),
              write: can(dashboard.permissions, 'returns:write'),
              receive: can(dashboard.permissions, 'returns:receive'),
              refund: can(dashboard.permissions, 'orders:refund'),
            }}
          />
        }
      >
        <Link
          to="/$orgSlug/$storeSlug/$envSlug/orders/$orderId"
          params={{ ...orderParams, orderId: item.order_id }}
          className="underline"
        >
          {t(m.detail.order, { number: item.order_number ?? '' })}
        </Link>
        <span className="text-muted-fg num">{money(item.items_value_amount)}</span>
        <StatusBadge tone={status.tone}>{t(status.label)}</StatusBadge>
      </PageHeader>
      <DetailPageBody
        top={<ReturnProgress item={item} />}
        main={
          <>
            <SectionCard
              hue="items"
              icon={ShoppingBag}
              title={t(m.detail.items)}
              count={t(m.detail.units, { count: units })}
              aside={
                writable ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      setChanging(true);
                    }}
                  >
                    {t(m.lines.change)}
                  </Button>
                ) : null
              }
            >
              <ul>
                {item.lines.map((line) => (
                  <li
                    key={line.id}
                    className="border-border flex items-start gap-3 border-b px-4 py-3 last:border-b-0"
                  >
                    <QuantityBadge>{times(line.quantity_requested)}</QuantityBadge>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <p className="font-medium">
                        {line.variant_name
                          ? `${line.product_name} · ${line.variant_name}`
                          : line.product_name}
                      </p>
                      {line.sku ? (
                        <p>
                          <Chip mono>{t(m.detail.sku, { sku: line.sku })}</Chip>
                        </p>
                      ) : null}
                      <p className="text-muted-fg num">
                        {t(m.detail.quantities, {
                          requested: line.quantity_requested,
                          approved: line.quantity_approved,
                          received: line.quantity_received,
                          restocked: line.quantity_restocked,
                        })}
                      </p>
                      {line.reason ? (
                        <p>
                          {line.reason.name}
                          {line.reason_comment ? ` · ${line.reason_comment}` : ''}
                        </p>
                      ) : null}
                      {line.condition ? (
                        <p className="text-muted-fg">
                          {t(m.detail.condition, { condition: t(m.condition[line.condition]) })}
                        </p>
                      ) : null}
                      {line.inspection_note ? (
                        <p className="text-muted-fg">{line.inspection_note}</p>
                      ) : null}
                      {line.photo_asset_ids.length > 0 ? (
                        <ReturnPhotos client={client} ids={line.photo_asset_ids} />
                      ) : null}
                      {line.resolution === 'exchange' && line.exchange_quantity !== null ? (
                        <p className="text-muted-fg">
                          {t(m.detail.exchangeFor, { quantity: line.exchange_quantity })}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <StatusBadge tone="neutral">{t(m.resolution[line.resolution])}</StatusBadge>
                      <span className="num font-medium">{money(line.value_amount)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </SectionCard>
            {(
              [
                [m.detail.customerComment, item.customer_comment, 'customer', MessageSquare],
                [m.detail.staffNote, item.staff_note, 'neutral', StickyNote],
                [m.detail.rejection, item.rejection_reason, 'neutral', XCircle],
                [m.detail.cancellation, cancellation, 'neutral', XCircle],
              ] as const
            ).map(([label, text, hue, icon]) =>
              text ? (
                <SectionCard key={label.key} hue={hue} icon={icon} title={t(label)}>
                  <p className="px-4 py-3 break-words whitespace-pre-wrap">{text}</p>
                </SectionCard>
              ) : null,
            )}
          </>
        }
        rail={
          <>
            {isOpenReturn(item) ? (
              <SectionCard hue="payment" icon={Undo2} title={t(m.preview.title)}>
                <div className="px-4 py-3">
                  <ReturnResolution client={client} item={item} />
                </div>
              </SectionCard>
            ) : null}
            <SectionCard
              hue="payment"
              icon={Banknote}
              title={t(m.detail.summary)}
              aside={
                item.fees_waived ? (
                  <StatusBadge tone="info">{t(m.detail.feesWaived)}</StatusBadge>
                ) : null
              }
            >
              <KeyValueList>
                <KeyValue label={t(m.detail.itemsValue)} mono>
                  {money(item.items_value_amount)}
                </KeyValue>
                <KeyValue label={t(m.detail.shippingFee)} mono>
                  {money(item.return_shipping_fee_amount)}
                </KeyValue>
                <KeyValue label={t(m.detail.restockingFee)} mono>
                  {money(item.restocking_fee_amount)}
                </KeyValue>
              </KeyValueList>
              {item.refund_ids.length > 0 || item.exchange_order_id ? (
                <div className="border-border flex flex-col gap-1 border-t px-4 py-3">
                  {item.refund_ids.length > 0 ? (
                    <p>{t(m.detail.refunds, { count: item.refund_ids.length })}</p>
                  ) : null}
                  {item.exchange_order_id ? (
                    <p>
                      <Link
                        to="/$orgSlug/$storeSlug/$envSlug/orders/$orderId"
                        params={{ ...orderParams, orderId: item.exchange_order_id }}
                        className="underline"
                      >
                        {t(m.detail.exchangeOrder)}
                      </Link>
                    </p>
                  ) : null}
                </div>
              ) : null}
            </SectionCard>
            <SectionCard hue="delivery" icon={Truck} title={t(m.detail.shipping)}>
              <KeyValueList>
                <KeyValue label={t(m.detail.method)}>{t(m.method[item.return_method])}</KeyValue>
                {item.tracking_number ? (
                  <KeyValue label={t(m.detail.tracking)} mono>
                    {[item.carrier, item.tracking_number].filter(Boolean).join(' · ')}
                  </KeyValue>
                ) : null}
                {item.return_deadline_at && item.status === 'approved' ? (
                  <KeyValue label={t(m.detail.shipBackBy)}>
                    {format.date(item.return_deadline_at)}
                  </KeyValue>
                ) : null}
              </KeyValueList>
            </SectionCard>
          </>
        }
      />
      {changing ? (
        <ReturnLinesDialog
          client={client}
          item={item}
          onClose={() => {
            setChanging(false);
          }}
        />
      ) : null}
    </SurfaceCanvas>
  );
}
