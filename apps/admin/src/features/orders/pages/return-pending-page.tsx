import { returnList, type ReturnListItem } from '@commerce/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { Banknote, ShoppingBag, Truck, Undo2 } from 'lucide-react';
import { DetailPageSkeleton } from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import { PageHeader, Skeleton, StatusBadge } from '../../../shared/ui';
import { RETURN_STEPS } from '../components/return-progress';
import { returnMessages as m } from '../lib/return-messages';
import { RETURN_STATUS } from '../lib/returns-list';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug/returns/$returnId');

/** The return detail while it loads: the header from the list's row when there is one. */
export function ReturnPendingPage() {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const { returnId, orgSlug, storeSlug, envSlug } = route.useParams();
  const row = useQueryClient()
    .getQueriesData<{ items: ReturnListItem[] }>({ queryKey: [returnList.name] })
    .flatMap(([, page]) => page?.items ?? [])
    .find((item) => item.id === returnId);
  const listHref = `/${orgSlug}/${storeSlug}/${envSlug}/returns`;
  const status = row ? RETURN_STATUS[row.status] : null;
  const order = `${t(m.detail.order, { number: row?.order_number ?? '' })} · `;

  return (
    <DetailPageSkeleton
      header={
        <PageHeader
          title={row ? t(m.detail.heading, { number: row.number }) : ''}
          back={{
            label: t(m.title),
            href: listHref,
            onBack: () => {
              void router.navigate({ href: listHref });
            },
          }}
          actions={<Skeleton className="h-8 w-28 rounded-md" />}
        >
          {row && status ? (
            <>
              <span className="text-muted-fg">
                {order}
                <span className="num">{format.money(row.items_value_amount, row.currency)}</span>
              </span>
              <StatusBadge tone={status.tone}>{t(status.label)}</StatusBadge>
            </>
          ) : (
            <Skeleton className="h-4 w-40" />
          )}
        </PageHeader>
      }
      progress={RETURN_STEPS}
      main={[
        { hue: 'items', icon: ShoppingBag, title: t(m.detail.items), shape: 'media', rows: 2 },
      ]}
      rail={[
        { hue: 'payment', icon: Undo2, title: t(m.preview.title), rows: 2 },
        { hue: 'payment', icon: Banknote, title: t(m.detail.summary), rows: 3 },
        { hue: 'delivery', icon: Truck, title: t(m.detail.shipping), rows: 2 },
      ]}
    />
  );
}
