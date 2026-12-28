import { draftOrderList, type DraftOrderSummary } from '@commerce/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { CreditCard, Package, ShoppingBag, UserRound } from 'lucide-react';
import { DetailPageSkeleton } from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import { PageHeader, Skeleton } from '../../../shared/ui';
import { draftMessages as m } from '../lib/draft-messages';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug/draft-orders/$draftId');

/** The draft order while it loads: the header from the list's row when there is one. */
export function DraftPendingPage() {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const { draftId, orgSlug, storeSlug, envSlug } = route.useParams();
  const row = useQueryClient()
    .getQueriesData<{ items: DraftOrderSummary[] }>({ queryKey: [draftOrderList.name] })
    .flatMap(([, page]) => page?.items ?? [])
    .find((item) => item.id === draftId);
  const listHref = `/${orgSlug}/${storeSlug}/${envSlug}/draft-orders`;
  const who = row ? (row.customer.name ?? row.customer.email) : null;

  return (
    <DetailPageSkeleton
      header={
        <PageHeader
          title={row ? t(m.heading, { number: row.draft_number ?? '' }) : ''}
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
            <span className="text-muted-fg">
              {who ? `${who} · ` : null}
              <span className="num">{format.money(row.total.amount, row.total.currency)}</span>
            </span>
          ) : (
            <Skeleton className="h-4 w-40" />
          )}
        </PageHeader>
      }
      main={[
        { hue: 'items', icon: ShoppingBag, title: t(m.products.title), shape: 'media', rows: 2 },
        { hue: 'delivery', icon: Package, title: t(m.delivery.title), rows: 2 },
      ]}
      rail={[
        { hue: 'payment', icon: CreditCard, title: t(m.summary.title), rows: 4 },
        { hue: 'customer', icon: UserRound, title: t(m.customer.title), rows: 3 },
      ]}
    />
  );
}
