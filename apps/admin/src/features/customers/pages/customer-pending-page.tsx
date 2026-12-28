import { customerList } from '@commerce/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { BarChart3, Clock, ShoppingBag, StickyNote, UserRound } from 'lucide-react';
import { DetailPageSkeleton } from '../../../shared/detail';
import { useT } from '../../../shared/i18n';
import { PageHeader, Skeleton } from '../../../shared/ui';
import { customersMessages as m } from '../lib/messages';
import { customerName, type CustomerRow } from '../lib/types';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug/customers/$customerId');

/** The row of the customer in any cached page of the customers list. */
function useListedCustomer(customerId: string): CustomerRow | undefined {
  return useQueryClient()
    .getQueriesData<{ items: CustomerRow[] }>({ queryKey: [customerList.name] })
    .flatMap(([, page]) => page?.items ?? [])
    .find((row) => row.id === customerId);
}

/** The customer detail while it loads: the name from the list's row, and the cards as skeletons. */
export function CustomerPendingPage() {
  const t = useT();
  const router = useRouter();
  const { customerId, orgSlug, storeSlug, envSlug } = route.useParams();
  const row = useListedCustomer(customerId);
  const listHref = `/${orgSlug}/${storeSlug}/${envSlug}/customers`;

  return (
    <DetailPageSkeleton
      header={
        <PageHeader
          title={row ? customerName(row) : ''}
          back={{
            label: t(m.title),
            href: listHref,
            onBack: () => {
              void router.navigate({ href: listHref });
            },
          }}
          actions={<Skeleton className="h-8 w-28 rounded-md" />}
        >
          <Skeleton className="h-4 w-40" />
        </PageHeader>
      }
      main={[
        { hue: 'items', icon: ShoppingBag, title: t(m.orders.title), shape: 'media', rows: 3 },
        { hue: 'neutral', icon: StickyNote, title: t(m.activity.notesTitle), rows: 2 },
        {
          hue: 'neutral',
          icon: Clock,
          title: t(m.activity.timelineTitle),
          shape: 'timeline',
          rows: 3,
        },
      ]}
      rail={[
        { hue: 'payment', icon: BarChart3, title: t(m.stats.title), rows: 7 },
        { hue: 'customer', icon: UserRound, title: t(m.contact.title), rows: 3 },
      ]}
    />
  );
}
