import { useQueryClient } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import {
  Boxes,
  Clock,
  CreditCard,
  Globe,
  Image as ImageIcon,
  ShieldCheck,
  Tag,
  UserRound,
} from 'lucide-react';
import { DetailPageSkeleton, StatTilesSkeleton } from '../../../shared/detail';
import { useT } from '../../../shared/i18n';
import { PageHeader, Skeleton, StatusBadge } from '../../../shared/ui';
import { productList } from '../api/catalog-contracts';
import { productMessages as m } from '../lib/messages';
import type { ProductRow } from '../lib/types';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug/products/$productId/');

const TONE = { draft: 'neutral', active: 'ok', archived: 'warn' } as const;

/** The row of the product in any cached page of the products list. */
function useListedProduct(productId: string): ProductRow | undefined {
  return useQueryClient()
    .getQueriesData<{ items: ProductRow[] }>({ queryKey: [productList.name] })
    .flatMap(([, page]) => page?.items ?? [])
    .find((row) => row.id === productId);
}

/**
 * The product page while it loads: the header from the list's row when there is one, and the cards
 * as skeletons. The row only feeds this view; it is never written into the detail query.
 */
export function ProductPendingPage() {
  const t = useT();
  const router = useRouter();
  const { productId, orgSlug, storeSlug, envSlug } = route.useParams();
  const row = useListedProduct(productId);
  const listHref = `/${orgSlug}/${storeSlug}/${envSlug}/products`;

  return (
    <DetailPageSkeleton
      header={
        <PageHeader
          title={row?.name ?? ''}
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
            <>
              <span className="text-muted-fg">
                {t(m.page.subtitle, { type: row.product_type.name, count: row.variants_count })}
              </span>
              <StatusBadge tone={TONE[row.status]}>{t(m.status[row.status])}</StatusBadge>
            </>
          ) : (
            <Skeleton className="h-4 w-40" />
          )}
        </PageHeader>
      }
      top={<StatTilesSkeleton />}
      main={[
        { hue: 'payment', icon: CreditCard, title: t(m.page.sales), rows: 3 },
        { hue: 'items', icon: Boxes, title: t(m.page.variants), shape: 'media', rows: 3 },
        { hue: 'customer', icon: UserRound, title: t(m.page.recentOrders), rows: 4 },
        { hue: 'invoice', icon: ImageIcon, title: t(m.page.media), shape: 'media', rows: 2 },
      ]}
      rail={[
        { hue: 'delivery', icon: Globe, title: t(m.page.availability), rows: 2 },
        { hue: 'payment', icon: CreditCard, title: t(m.page.priceCard), rows: 2 },
        { hue: 'neutral', icon: Tag, title: t(m.page.organization), rows: 4 },
        { hue: 'risk', icon: ShieldCheck, title: t(m.page.readiness), rows: 2 },
        { hue: 'neutral', icon: Clock, title: t(m.page.history), rows: 0 },
      ]}
    />
  );
}
