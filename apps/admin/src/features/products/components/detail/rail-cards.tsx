import type { Product } from '@commerce/contracts';
import { Clock, CreditCard, Globe, ShieldCheck, Tag } from 'lucide-react';
import { KeyValue, KeyValueList, SectionCard, Skeleton } from '../../../../shared/detail';
import { useFormat, useT } from '../../../../shared/i18n';
import { Button, SkeletonRegion, StatusBadge } from '../../../../shared/ui';
import type { Named } from '../../hooks/use-organization-names';
import { channelState } from '../../lib/channel-state';
import { productMessages as m } from '../../lib/messages';
import { marginPercent } from '../../lib/money';
import type { ReadinessIssue } from '../../lib/readiness';
import { ReadinessBadge, ReadinessList } from '../readiness';

type Channel = { id: string; name: string };

const DASH = '—';

/** Whether the product is listed, and since when, in every channel of the store. */
export function AvailabilitySummary({
  product,
  channels,
}: {
  product: Product;
  channels: readonly Channel[];
}) {
  const t = useT();
  const format = useFormat();
  const note = (channel: Channel) => {
    const listing = product.channel_listings.find((item) => item.channel === channel.id);
    if (!listing) {
      const priced = product.variants.some((variant) =>
        variant.channel_listings.some((item) => item.channel === channel.id && item.price !== null),
      );
      return priced ? '' : t(m.page.noPrices);
    }
    const since = !listing.is_published
      ? t(m.page.notPublished)
      : listing.published_at
        ? t(m.page.since, { date: format.date(listing.published_at) })
        : '';
    const lists = t(listing.visible_in_listings ? m.page.inListings : m.page.notInListings);
    return [since, lists].filter((part) => part !== '').join(' · ');
  };
  return (
    <SectionCard hue="delivery" icon={Globe} title={t(m.page.availability)}>
      <ul className="py-2">
        {channels.map((channel) => {
          const state = channelState(
            product.channel_listings.find((item) => item.channel === channel.id),
          );
          return (
            <li key={channel.id} className="flex items-center justify-between gap-3 px-4 py-1.5">
              <span className="min-w-0">
                <span className="block font-medium">{channel.name}</span>
                <span className="text-muted-fg block text-xs">{note(channel)}</span>
              </span>
              <StatusBadge tone={state.tone}>{t(state.label)}</StatusBadge>
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}

/** The price range of each channel and, with `products:read_cost`, the margin. */
export function PriceSummary({
  product,
  channels,
}: {
  product: Product;
  channels: readonly Channel[];
}) {
  const t = useT();
  const format = useFormat();
  const margins = product.variants.flatMap((variant) =>
    variant.channel_listings.flatMap((item) => {
      const margin = marginPercent(item.price ?? '', item.cost ?? '');
      return margin === null ? [] : [margin];
    }),
  );
  const percent = (value: number) => format.percent(value / 100);
  const priced = product.channel_listings.filter((listing) => listing.price_min !== null);
  return (
    <SectionCard
      hue="payment"
      icon={CreditCard}
      title={t(m.page.priceCard)}
      aside={
        priced.length === 0 ? <span className="text-muted-fg">{t(m.page.noPrice)}</span> : null
      }
    >
      {priced.length === 0 ? null : (
        <KeyValueList>
          {priced.map((listing) => (
            <KeyValue
              key={listing.channel}
              mono
              label={channels.find((item) => item.id === listing.channel)?.name ?? DASH}
            >
              {listing.price_max === null || listing.price_max === listing.price_min
                ? format.money(listing.price_min ?? '0', listing.currency)
                : t(m.page.range, {
                    min: format.money(listing.price_min ?? '0', listing.currency),
                    max: format.money(listing.price_max, listing.currency),
                  })}
            </KeyValue>
          ))}
          {margins.length > 0 ? (
            <KeyValue label={t(m.page.margin)} mono>
              {Math.min(...margins) === Math.max(...margins)
                ? percent(Math.min(...margins))
                : t(m.page.range, {
                    min: percent(Math.min(...margins)),
                    max: percent(Math.max(...margins)),
                  })}
            </KeyValue>
          ) : null}
        </KeyValueList>
      )}
    </SectionCard>
  );
}

export function NamedValue({ value }: { value: Named }) {
  const t = useT();
  switch (value.state) {
    case 'named':
      return value.name;
    case 'loading':
      return (
        <SkeletonRegion className="inline-block">
          <Skeleton className="h-3 w-24" />
        </SkeletonRegion>
      );
    case 'unavailable':
      return <span className="text-muted-fg">{t(m.page.unavailableName)}</span>;
    case 'none':
      return <span className="text-muted-fg">{t(m.page.notSet)}</span>;
  }
}

export function OrganizationSummary({
  product,
  names,
}: {
  product: Product;
  names: { category: Named; brand: Named; taxClass: Named };
}) {
  const t = useT();
  return (
    <SectionCard hue="neutral" icon={Tag} title={t(m.page.organization)}>
      <KeyValueList>
        <KeyValue label={t(m.page.type)}>{product.product_type.name}</KeyValue>
        <KeyValue label={t(m.page.category)}>
          <NamedValue value={names.category} />
        </KeyValue>
        <KeyValue label={t(m.page.brand)}>
          <NamedValue value={names.brand} />
        </KeyValue>
        <KeyValue label={t(m.page.taxClass)}>
          <NamedValue value={names.taxClass} />
        </KeyValue>
        {product.rating.average === null ? null : (
          <KeyValue label={t(m.page.rating)} mono>
            {t(m.cells.rating, {
              average: product.rating.average,
              count: product.rating.count,
            })}
          </KeyValue>
        )}
        {product.external_reference ? (
          <KeyValue label={t(m.page.reference)} mono>
            {product.external_reference}
          </KeyValue>
        ) : null}
      </KeyValueList>
    </SectionCard>
  );
}

export function ReadinessSummary({
  issues,
  channelName,
  onFix,
}: {
  issues: readonly ReadinessIssue[];
  channelName: (id: string) => string;
  /** Opens the editor; without it the user cannot write. */
  onFix?: (() => void) | undefined;
}) {
  const t = useT();
  return (
    <SectionCard
      hue="risk"
      icon={ShieldCheck}
      title={t(m.page.readiness)}
      aside={<ReadinessBadge issues={issues} />}
    >
      {issues.length === 0 ? null : (
        <div className="flex flex-col items-start gap-2 px-4 py-3">
          <ReadinessList issues={issues} channelName={channelName} />
          {onFix ? (
            <Button variant="ghost" size="sm" className="px-1 underline" onClick={onFix}>
              {t(m.page.fix)}
            </Button>
          ) : null}
        </div>
      )}
    </SectionCard>
  );
}

export function HistorySummary({ product, onOpen }: { product: Product; onOpen: () => void }) {
  const t = useT();
  const format = useFormat();
  return (
    <SectionCard
      hue="neutral"
      icon={Clock}
      title={t(m.page.history)}
      count={t(m.page.edited, { date: format.dateTime(product.updated_at) })}
      aside={
        <Button
          variant="ghost"
          size="sm"
          className="underline"
          aria-label={t(m.page.openHistory)}
          onClick={onOpen}
        >
          {t(m.page.view)}
        </Button>
      }
    />
  );
}
