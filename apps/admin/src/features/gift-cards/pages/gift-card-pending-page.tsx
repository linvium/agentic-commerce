import { giftCardList, type GiftCard } from '@commerce/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { Clock, Info, UserRound, Wallet } from 'lucide-react';
import { DetailPageSkeleton } from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import { PageHeader, Skeleton } from '../../../shared/ui';
import { giftCardMessages as m } from '../lib/messages';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug/gift-cards/$giftCardId');

/** The gift card while it loads: the header from the list's row when there is one. */
export function GiftCardPendingPage() {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const { giftCardId, orgSlug, storeSlug, envSlug } = route.useParams();
  const row = useQueryClient()
    .getQueriesData<{ items: GiftCard[] }>({ queryKey: [giftCardList.name] })
    .flatMap(([, page]) => page?.items ?? [])
    .find((item) => item.id === giftCardId);
  const listHref = `/${orgSlug}/${storeSlug}/${envSlug}/gift-cards`;

  return (
    <DetailPageSkeleton
      header={
        <PageHeader
          title={row?.masked_code ?? ''}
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
            <span className="text-muted-fg num">
              {format.money(row.current_balance, row.currency)}
            </span>
          ) : (
            <Skeleton className="h-4 w-40" />
          )}
        </PageHeader>
      }
      main={[
        { hue: 'payment', icon: Wallet, title: t(m.detail.balance), rows: 4 },
        { hue: 'neutral', icon: Clock, title: t(m.sections.ledger), shape: 'timeline', rows: 3 },
      ]}
      rail={[
        { hue: 'neutral', icon: Info, title: t(m.sections.details), rows: 5 },
        { hue: 'customer', icon: UserRound, title: t(m.sections.recipient), rows: 6 },
      ]}
    />
  );
}
