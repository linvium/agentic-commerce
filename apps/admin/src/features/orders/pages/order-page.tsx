import { useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { can, dashboardContextQuery } from '../../dashboard';
import { DetailPageBody } from '../../../shared/detail';
import { useT } from '../../../shared/i18n';
import { PageHeader, SurfaceCanvas } from '../../../shared/ui';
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
import { OrderReturns } from '../components/order-returns';
import { OrderSummaryLine } from '../components/order-summary';
import { OrderTags } from '../components/order-tags';
import { OrderTimeline } from '../components/order-timeline';
import { OrderUnpaidBanner } from '../components/order-unpaid-banner';
import { orderMessages as m } from '../messages';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug/orders/$orderId');
const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

/** The order detail: header actions, progress, items, fulfillments and timeline, and beside them payment, customer, delivery, invoices, risk and tags (F18 §12.2). */
export function OrderPage() {
  const t = useT();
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
        <OrderSummaryLine
          who={who}
          total={order.totals.total.gross}
          currency={order.currency}
          status={order.status}
          chargeStatus={order.payment.charge_status}
          onHold={order.is_on_hold}
          test={order.is_test}
        />
      </PageHeader>
      <DetailPageBody
        top={
          <>
            <OrderHoldBanner order={order} />
            <OrderUnpaidBanner order={order} />
            <OrderProgress order={order} />
          </>
        }
        main={
          <>
            <OrderItems client={client} order={order} />
            <OrderFulfillments
              client={client}
              order={order}
              canFulfill={can(dashboard.permissions, 'orders:fulfill')}
              canBuyLabels={can(dashboard.permissions, 'shipping:labels')}
            />
            {can(dashboard.permissions, 'returns:read') ? (
              <OrderReturns client={client} order={order} />
            ) : null}
            <OrderTimeline client={client} orderId={order.id} canNote={canNote} />
          </>
        }
        rail={
          <>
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
          </>
        }
      />
      {payment.dialogs}
    </SurfaceCanvas>
  );
}
