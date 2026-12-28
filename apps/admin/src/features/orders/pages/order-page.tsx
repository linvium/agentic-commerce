import { useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { can, dashboardContextQuery } from '../../dashboard';
import { useFormat, useT } from '../../../shared/i18n';
import { PageHeader, StatusBadge, SurfaceCanvas } from '../../../shared/ui';
import { orderQuery } from '../api/queries';
import { OrderActions } from '../components/order-actions';
import { customerName, OrderCustomer } from '../components/order-customer';
import { OrderDelivery } from '../components/order-delivery';
import { OrderFulfillments } from '../components/order-fulfillments';
import { OrderHoldBanner, OrderRiskCard } from '../components/order-hold';
import { OrderInvoices } from '../components/order-invoices';
import { OrderItems } from '../components/order-items';
import { OrderPaymentCard, usePaymentActions } from '../components/order-payment-card';
import { OrderProgress } from '../components/order-progress';
import { OrderTags } from '../components/order-tags';
import { OrderTimeline } from '../components/order-timeline';
import { OrderUnpaidBanner } from '../components/order-unpaid-banner';
import { orderStatusTones } from '../lib/orders-list';
import { orderMessages as m } from '../messages';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug/orders/$orderId');
const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

/** The order detail: header actions, progress, items, fulfillments and timeline, and beside them payment, customer, delivery, invoices, risk and tags (F18 §12.2). */
export function OrderPage() {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const { orderId, orgSlug, storeSlug, envSlug } = route.useParams();
  const { environmentId } = storeRoute.useRouteContext();
  const { api } = router.options.context;
  const client = { ...api, environmentId };
  const { data: order } = useSuspenseQuery(orderQuery(api, environmentId, orderId));
  const { data: dashboard } = useSuspenseQuery(dashboardContextQuery(api, environmentId));
  const payment = usePaymentActions(client, order);
  const canNote =
    order.available_actions.includes('add_note') && can(dashboard.permissions, 'orders:write');
  const status = orderStatusTones.status[order.status];
  const charge = orderStatusTones.charge[order.payment.charge_status];
  const who = customerName(order) || order.customer_email;
  const listHref = `/${orgSlug}/${storeSlug}/${envSlug}/orders`;

  return (
    <SurfaceCanvas>
      <PageHeader
        title={t(m.detail.heading, { number: order.number ?? '' })}
        back={{
          label: t(m.title),
          href: listHref,
          onBack: () => {
            void router.navigate({ href: listHref });
          },
        }}
        actions={<OrderActions client={client} order={order} onPayment={payment.open} />}
      >
        <span className="text-muted-fg">
          {who ? `${who} · ` : null}
          <span className="num">{format.money(order.totals.total.gross, order.currency)}</span>
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {charge ? <StatusBadge tone={charge.tone}>{t(charge.label)}</StatusBadge> : null}
          {status ? <StatusBadge tone={status.tone}>{t(status.label)}</StatusBadge> : null}
          {order.is_on_hold ? <StatusBadge tone="bad">{t(m.detail.onHold)}</StatusBadge> : null}
          {order.is_test ? <StatusBadge tone="neutral">{t(m.detail.test)}</StatusBadge> : null}
        </span>
      </PageHeader>
      <div className="flex flex-col gap-4 p-4 md:p-6">
        <OrderHoldBanner order={order} />
        <OrderUnpaidBanner order={order} />
        <OrderProgress order={order} />
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="flex min-w-0 flex-col gap-4">
            <OrderItems client={client} order={order} />
            <OrderFulfillments
              client={client}
              order={order}
              canFulfill={can(dashboard.permissions, 'orders:fulfill')}
              canBuyLabels={can(dashboard.permissions, 'shipping:labels')}
            />
            <OrderTimeline client={client} orderId={order.id} canNote={canNote} />
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <OrderPaymentCard
              client={client}
              order={order}
              canRefund={can(dashboard.permissions, 'orders:refund')}
              onAction={payment.open}
            />
            <OrderCustomer order={order} />
            <OrderDelivery order={order} />
            <OrderInvoices
              client={client}
              order={order}
              canWrite={can(dashboard.permissions, 'orders:write')}
            />
            <OrderRiskCard order={order} />
            <OrderTags tags={order.tags} />
          </div>
        </div>
      </div>
      {payment.dialogs}
    </SurfaceCanvas>
  );
}
