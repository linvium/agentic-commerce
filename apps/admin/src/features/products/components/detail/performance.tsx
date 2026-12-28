import { useState, type ReactNode } from 'react';
import { CreditCard } from 'lucide-react';
import { SectionCard } from '../../../../shared/detail';
import { useFormat, useT } from '../../../../shared/i18n';
import { Skeleton, SkeletonRegion, cn } from '../../../../shared/ui';
import type { ProductStock } from '../../hooks/use-product-stock';
import { productMessages as m } from '../../lib/messages';
import { SAMPLE_STATISTICS as sample } from '../../lib/sample-statistics';
import { SampleChip } from './sample-chip';

function Tile({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: ReactNode;
  note: string;
  tone?: 'ok' | 'warn' | undefined;
}) {
  return (
    <div className="surface-card px-4 py-3.5">
      <dt className="text-muted-fg text-xs">{label}</dt>
      <dd className="num mt-0.5 text-xl font-semibold">{value}</dd>
      <dd
        className={cn(
          'text-xs',
          tone === 'ok' ? 'text-ok-fg' : tone === 'warn' ? 'text-warn-fg' : 'text-muted-fg',
        )}
      >
        {note}
      </dd>
    </div>
  );
}

/** The stat tiles: sample figures, and the real stock when it can be read. */
export function Performance({
  currency,
  stock,
  stockPending,
}: {
  currency: string;
  stock: ProductStock | null;
  stockPending: boolean;
}) {
  const t = useT();
  const format = useFormat();
  const change = (value: number) =>
    t(m.page.change, { change: `${value > 0 ? '+' : ''}${format.percent(value)}` });
  return (
    <section aria-labelledby="product-performance" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="product-performance" className="text-sm font-semibold">
          {t(m.page.performance)}
        </h2>
        <SampleChip />
        <span className="text-muted-fg ml-auto text-xs">{t(m.page.period)}</span>
      </div>
      <dl
        className={cn(
          'grid grid-cols-2 gap-3',
          stock || stockPending ? 'lg:grid-cols-5' : 'lg:grid-cols-4',
        )}
      >
        <Tile
          label={t(m.page.unitsSold)}
          value={format.number(sample.unitsSold)}
          note={change(sample.unitsSoldChange)}
          tone="ok"
        />
        <Tile
          label={t(m.page.revenue)}
          value={format.money(sample.revenue, currency)}
          note={change(sample.revenueChange)}
          tone="ok"
        />
        <Tile
          label={t(m.page.orders)}
          value={format.number(sample.orders)}
          note={t(m.page.unitsPerOrder, { value: format.number(sample.unitsPerOrder) })}
        />
        {stock ? (
          <Tile
            label={t(m.page.inStock)}
            value={format.number(stock.total)}
            note={
              stock.out + stock.low > 0
                ? t(m.page.stockAlerts, { out: stock.out, low: stock.low })
                : t(m.page.stockLive)
            }
            tone={stock.out + stock.low > 0 ? 'warn' : undefined}
          />
        ) : stockPending ? (
          <SkeletonRegion className="surface-card flex flex-col gap-2 p-4">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-6 w-16" />
          </SkeletonRegion>
        ) : null}
        <Tile
          label={t(m.page.returned)}
          value={format.number(sample.returned)}
          note={t(m.page.returnRate, { rate: format.percent(sample.returnRate) })}
        />
      </dl>
    </section>
  );
}

const DAY_MS = 86_400_000;

export function SalesChart() {
  const t = useT();
  const format = useFormat();
  const [now] = useState(() => Date.now());
  const days = sample.salesPerDay;
  const max = Math.max(...days);
  return (
    <SectionCard hue="payment" icon={CreditCard} title={t(m.page.sales)} aside={<SampleChip />}>
      <p className="text-muted-fg px-4 pt-3 text-xs">
        {t(m.page.salesPeriod, {
          from: format.date(now - (days.length - 1) * DAY_MS),
          to: format.date(now),
        })}
      </p>
      <div
        role="img"
        aria-label={t(m.page.salesChart, { min: Math.min(...days), max })}
        className="flex h-28 items-end gap-1 px-4 pt-2 pb-3"
      >
        {days
          .map((units, index) => ({ units, day: now - (days.length - 1 - index) * DAY_MS }))
          .map(({ units, day }) => (
            <span
              key={day}
              className="bg-section-payment-fg flex-1 rounded-t-sm"
              style={{ height: `${String((units / max) * 100)}%` }}
            />
          ))}
      </div>
    </SectionCard>
  );
}
