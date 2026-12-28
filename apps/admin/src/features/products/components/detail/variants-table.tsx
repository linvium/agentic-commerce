import type { Product, Variant } from '@commerce/contracts';
import { Boxes } from 'lucide-react';
import { SectionCard } from '../../../../shared/detail';
import { useFormat, useT } from '../../../../shared/i18n';
import { StatusBadge } from '../../../../shared/ui';
import type { ProductStock, VariantStock } from '../../hooks/use-product-stock';
import { productMessages as m } from '../../lib/messages';
import { sampleSold } from '../../lib/sample-statistics';
import { SampleChip } from './sample-chip';

type Channel = { id: string; name: string };

const DASH = '—';

/** On sale in some listed channel, paused in all of them, or without a price anywhere. */
function forSale(variant: Variant): 'yes' | 'paused' | 'no' {
  const priced = variant.channel_listings.filter((listing) => listing.price !== null);
  if (priced.length === 0) return 'no';
  return priced.some((listing) => listing.is_available_for_purchase) ? 'yes' : 'paused';
}

export function ForSale({ variant }: { variant: Variant }) {
  const t = useT();
  const state = forSale(variant);
  return <StatusBadge tone={state === 'yes' ? 'ok' : 'neutral'}>{t(m.page[state])}</StatusBadge>;
}

export function StockFigure({ stock }: { stock: VariantStock | undefined }) {
  const t = useT();
  const format = useFormat();
  if (!stock) return <span className="text-muted-fg">{DASH}</span>;
  const count = format.number(stock.available);
  if (stock.available <= 0) return <StatusBadge tone="bad">{t(m.page.out, { count })}</StatusBadge>;
  if (stock.low) return <StatusBadge tone="warn">{t(m.page.low, { count })}</StatusBadge>;
  return <span className="num">{count}</span>;
}

const HEAD = 'text-muted-fg border-border border-b px-4 py-2 text-xs font-medium';
const CELL = 'border-border border-b px-4 py-2.5';

/** The variants with their real prices and stock; "Sold" is sample data. */
export function VariantsTable({
  product,
  channels,
  stock,
}: {
  product: Product;
  channels: readonly Channel[];
  stock: ProductStock | null;
}) {
  const t = useT();
  const format = useFormat();
  const variants = [...product.variants].sort((a, b) => a.sort_order - b.sort_order);
  const listed = product.channel_listings.map((listing) => ({
    id: listing.channel,
    name: channels.find((channel) => channel.id === listing.channel)?.name ?? DASH,
    currency: listing.currency,
  }));
  return (
    <SectionCard
      hue="items"
      icon={Boxes}
      title={t(m.page.variants)}
      count={format.number(variants.length)}
      aside={<SampleChip />}
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] border-separate border-spacing-0 text-left [&_tbody_tr:last-child>*]:border-b-0">
          <thead>
            <tr>
              <th scope="col" className={HEAD}>
                {t(m.page.variant)}
              </th>
              <th scope="col" className={HEAD}>
                {t(m.page.sku)}
              </th>
              {listed.map((channel) => (
                <th key={channel.id} scope="col" className={`${HEAD} text-right`}>
                  {listed.length > 1
                    ? t(m.page.priceIn, { channel: channel.name })
                    : t(m.page.price)}
                </th>
              ))}
              {stock ? (
                <th scope="col" className={`${HEAD} text-right`}>
                  {t(m.page.inStock)}
                </th>
              ) : null}
              <th scope="col" className={`${HEAD} text-right`}>
                {t(m.page.sold)}
              </th>
              <th scope="col" className={HEAD}>
                {t(m.page.forSale)}
              </th>
            </tr>
          </thead>
          <tbody>
            {variants.map((variant, index) => (
              <tr key={variant.id}>
                <th scope="row" className={`${CELL} font-medium`}>
                  {variant.display_name}
                </th>
                <td className={`${CELL} num text-muted-fg`}>{variant.sku ?? DASH}</td>
                {listed.map((channel) => {
                  const price = variant.channel_listings.find(
                    (item) => item.channel === channel.id,
                  )?.price;
                  return (
                    <td key={channel.id} className={`${CELL} num text-right`}>
                      {price ? format.money(price, channel.currency) : DASH}
                    </td>
                  );
                })}
                {stock ? (
                  <td className={`${CELL} text-right`}>
                    <StockFigure stock={stock.byVariant.get(variant.id)} />
                  </td>
                ) : null}
                <td className={`${CELL} num text-right`}>{format.number(sampleSold(index))}</td>
                <td className={CELL}>
                  <ForSale variant={variant} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
}
