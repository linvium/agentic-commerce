import { orderList, type OrderSummary } from '@commerce/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { Clock, CreditCard, FileText, ShoppingBag, Truck, UserRound } from 'lucide-react';
import { DetailPageSkeleton } from '../../../shared/detail';
import { useT } from '../../../shared/i18n';
import { PageHeader, Skeleton } from '../../../shared/ui';
import { OrderSummaryLine } from '../components/order-summary';
import { invoiceMessages } from '../lib/invoice-messages';
import { orderMessages as m } from '../messages';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug/orders/$orderId');

/** The row of the order in any cached page of the orders list. */
function useListedOrder(orderId: string): OrderSummary | undefined {
  return useQueryClient()
    .getQueriesData<{ items: OrderSummary[] }>({ queryKey: [orderList.name] })
    .flatMap(([, page]) => page?.items ?? [])
    .find((row) => row.id === orderId);
}

/**
 * The order detail while it loads: the header from the list's row when there is one, and the cards
 * as skeletons. The row only feeds this view; it is never written into the detail query.
 */
export function OrderPendingPage() {
  const t = useT();
  const router = useRouter();
  const { orderId, orgSlug, storeSlug, envSlug } = route.useParams();
  const row = useListedOrder(orderId);
  const listHref = `/${orgSlug}/${storeSlug}/${envSlug}/orders`;

  return (
    <DetailPageSkeleton
      header={
        <PageHeader
          title={row ? t(m.detail.heading, { number: row.number ?? '' }) : ''}
          back={{
            label: t(m.title),
            href: listHref,
            onBack: () => {
              void router.navigate({ href: listHref });
            },
          }}
          actions={<Skeleton className="h-8 w-28 rounded-md" />}
        >
          {row ? (
            <OrderSummaryLine
              who={row.customer.name ?? row.customer.email}
              total={row.total.amount}
              currency={row.total.currency}
              status={row.status}
              chargeStatus={row.charge_status}
              onHold={row.is_on_hold}
              test={row.is_test}
            />
          ) : (
            <Skeleton className="h-4 w-40" />
          )}
        </PageHeader>
      }
      progress={5}
      main={[
        { hue: 'items', icon: ShoppingBag, title: t(m.detail.items), shape: 'media', rows: 3 },
        { hue: 'neutral', icon: Clock, title: t(m.timeline.title), shape: 'timeline', rows: 4 },
      ]}
      rail={[
        { hue: 'payment', icon: CreditCard, title: t(m.detail.payment), rows: 7 },
        { hue: 'customer', icon: UserRound, title: t(m.detail.customer), rows: 3 },
        { hue: 'delivery', icon: Truck, title: t(m.detail.delivery), rows: 4 },
        { hue: 'invoice', icon: FileText, title: t(invoiceMessages.title), rows: 2 },
      ]}
    />
  );
}
