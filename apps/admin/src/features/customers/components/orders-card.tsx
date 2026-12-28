import type { ApiClientOptions } from '@commerce/api-client';
import { useQuery } from '@tanstack/react-query';
import { Link, getRouteApi } from '@tanstack/react-router';
import { ShoppingBag } from 'lucide-react';
import { ordersList } from '../../orders';
import { SectionCard, MediaRowsShape } from '../../../shared/detail';
import { useFormat, useT, type MessageDescriptor } from '../../../shared/i18n';
import { StatusBadge, type StatusTone } from '../../../shared/ui';
import { customerOrdersQuery } from '../api/queries';
import { customersMessages as m } from '../lib/messages';

const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

type Statuses = Record<string, { label: MessageDescriptor; tone: StatusTone }>;

/** The status labels the orders list uses, so both screens say the same. */
const statusesOf = (key: string): Statuses =>
  ordersList.columns.find((column) => column.key === key)?.statuses ?? {};

/** The newest orders of a customer. */
export function OrdersCard({
  client,
  customerId,
  total,
}: {
  client: ApiClientOptions & { environmentId: string };
  customerId: string;
  /** The count of the customer's statistics, shown beside the title. */
  total: number;
}) {
  const t = useT();
  const format = useFormat();
  const params = storeRoute.useParams();
  const orders = useQuery(customerOrdersQuery(client, client.environmentId, customerId));
  const rows = orders.data?.items ?? [];
  const charge = statusesOf('charge_status');
  const shipment = statusesOf('shipment_status');
  const badge = (statuses: Statuses, value: string) => {
    const status = statuses[value];
    return status ? <StatusBadge tone={status.tone}>{t(status.label)}</StatusBadge> : value;
  };

  return (
    <SectionCard
      hue="items"
      icon={ShoppingBag}
      title={t(m.orders.title)}
      count={format.number(total)}
      loading={orders.isPending}
      skeleton={<MediaRowsShape rows={3} />}
    >
      {orders.isError ? (
        <p role="alert" className="text-bad-fg px-4 py-3">
          {t(m.orders.failed)}
        </p>
      ) : rows.length === 0 ? (
        <p className="text-muted-fg px-4 py-3">{t(m.orders.empty)}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-fg text-left text-xs">
              <tr className="border-border border-b">
                <th className="px-4 py-2 font-medium">{t(m.orders.order)}</th>
                <th className="px-4 py-2 font-medium">{t(m.orders.date)}</th>
                <th className="px-4 py-2 font-medium">{t(m.orders.payment)}</th>
                <th className="px-4 py-2 font-medium">{t(m.orders.fulfilment)}</th>
                <th className="px-4 py-2 text-right font-medium">{t(m.orders.total)}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((order) => (
                <tr key={order.id} className="border-border border-b last:border-b-0">
                  <td className="num px-4 py-2.5 font-medium">
                    <Link
                      to="/$orgSlug/$storeSlug/$envSlug/orders/$orderId"
                      params={{ ...params, orderId: order.id }}
                      className="underline-offset-2 hover:underline"
                    >
                      {t(m.orders.number, { number: order.number ?? '' })}
                    </Link>
                  </td>
                  <td className="text-muted-fg px-4 py-2.5 whitespace-nowrap">
                    {order.placed_at ? format.date(order.placed_at) : null}
                  </td>
                  <td className="px-4 py-2.5">{badge(charge, order.charge_status)}</td>
                  <td className="px-4 py-2.5">{badge(shipment, order.shipment_status)}</td>
                  <td className="num px-4 py-2.5 text-right whitespace-nowrap">
                    {format.money(order.total.amount, order.total.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );
}
