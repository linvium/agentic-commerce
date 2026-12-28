import type { Product } from '@commerce/contracts';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { Boxes } from 'lucide-react';
import { can } from '../../dashboard';
import { SectionCard, SheetSkeleton } from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import { Button, Sheet, StatusBadge } from '../../../shared/ui';
import { productQuery } from '../api/queries';
import { useOrganizationNames } from '../hooks/use-organization-names';
import { useProductStock, type ProductStock } from '../hooks/use-product-stock';
import { productMessages as m } from '../lib/messages';
import { readinessIssues } from '../lib/readiness';
import { SAMPLE_STATISTICS } from '../lib/sample-statistics';
import { SampleChip } from './detail/sample-chip';
import { AvailabilitySummary, OrganizationSummary } from './detail/rail-cards';
import { ForSale } from './detail/variants-table';
import { ReadinessBadge } from './readiness';

const TONE = { draft: 'neutral', active: 'ok', archived: 'warn' } as const;

type Channel = { id: string; name: string };

type QuickViewProps = {
  productId: string;
  environmentId: string;
  base: string;
  permissions: Parameters<typeof can>[0];
  channels: readonly Channel[];
  onClose: () => void;
};

/** The product beside the list: what it is, where it sells, and the way to its pages. */
export function ProductQuickView({
  productId,
  environmentId,
  base,
  permissions,
  channels,
  onClose,
}: QuickViewProps) {
  const t = useT();
  const router = useRouter();
  const { api } = router.options.context;
  const query = useQuery(productQuery(api, environmentId, productId));
  const href = `${base}/products/${productId}`;
  const open = (to: string) => {
    void router.navigate({ href: to });
  };
  return (
    <Sheet
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={query.data?.name ?? t(m.quickView.title)}
      size="sm"
      footer={
        <>
          {can(permissions, 'products:write') ? (
            <Button
              onClick={() => {
                open(`${href}/edit`);
              }}
            >
              {t(m.page.edit)}
            </Button>
          ) : null}
          <Button
            variant="primary"
            onClick={() => {
              open(href);
            }}
          >
            {t(m.quickView.openProduct)}
          </Button>
        </>
      }
    >
      {query.isError ? (
        <p role="alert" className="text-muted-fg text-sm">
          {t(m.page.unavailableName)}
        </p>
      ) : query.data ? (
        <QuickViewBody
          product={query.data}
          environmentId={environmentId}
          permissions={permissions}
          channels={channels}
        />
      ) : (
        <SheetSkeleton />
      )}
    </Sheet>
  );
}

function QuickViewBody({
  product,
  environmentId,
  permissions,
  channels,
}: {
  product: Product;
  environmentId: string;
  permissions: QuickViewProps['permissions'];
  channels: readonly Channel[];
}) {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const { api } = router.options.context;
  const names = useOrganizationNames(api, environmentId, product, permissions);
  const { stock } = useProductStock(
    api,
    environmentId,
    product,
    can(permissions, 'inventory:read'),
  );
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone={TONE[product.status]}>{t(m.status[product.status])}</StatusBadge>
        <ReadinessBadge issues={readinessIssues(product)} />
        <span className="text-muted-fg">
          {t(m.page.subtitle, {
            type: product.product_type.name,
            count: product.variants.length,
          })}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-3">
        <div className="surface-card px-3 py-2">
          <dt className="text-muted-fg flex flex-wrap items-center gap-1.5 text-xs">
            {t(m.quickView.soldShort)} <SampleChip />
          </dt>
          <dd className="num text-lg font-semibold">
            {format.number(SAMPLE_STATISTICS.unitsSold)}
          </dd>
        </div>
        {stock ? <StockTile stock={stock} /> : null}
      </dl>
      <QuickVariants product={product} channels={channels} />
      <AvailabilitySummary product={product} channels={channels} />
      <OrganizationSummary product={product} names={names} />
    </div>
  );
}

function StockTile({ stock }: { stock: ProductStock }) {
  const t = useT();
  const format = useFormat();
  return (
    <div className="surface-card px-3 py-2">
      <dt className="text-muted-fg text-xs">{t(m.page.inStock)}</dt>
      <dd className="num text-lg font-semibold">{format.number(stock.total)}</dd>
    </div>
  );
}

function QuickVariants({ product, channels }: { product: Product; channels: readonly Channel[] }) {
  const t = useT();
  const format = useFormat();
  const variants = [...product.variants].sort((a, b) => a.sort_order - b.sort_order);
  /** The prices of a variant in the channels the product is listed in. */
  const prices = (variant: Product['variants'][number]) =>
    product.channel_listings.flatMap((listing) => {
      const price = variant.channel_listings.find(
        (item) => item.channel === listing.channel,
      )?.price;
      if (!price) return [];
      const name = channels.find((channel) => channel.id === listing.channel)?.name;
      return [
        {
          channel: listing.channel,
          text: format.money(price, listing.currency),
          name,
        },
      ];
    });
  return (
    <SectionCard
      hue="items"
      icon={Boxes}
      title={t(m.page.variants)}
      count={format.number(variants.length)}
    >
      <ul className="py-1">
        {variants.map((variant) => (
          <li key={variant.id} className="flex items-center justify-between gap-3 px-4 py-1.5">
            <span className="min-w-0 font-medium break-words">{variant.display_name}</span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="num text-right">
                {prices(variant).map((price) => (
                  <span key={price.channel} className="block" title={price.name}>
                    {price.text}
                  </span>
                ))}
              </span>
              <ForSale variant={variant} />
            </span>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
