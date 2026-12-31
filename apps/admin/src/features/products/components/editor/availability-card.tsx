import { Globe } from 'lucide-react';
import { useId, useState, useSyncExternalStore } from 'react';
import { useController, useFormContext } from 'react-hook-form';
import { useReadOnly } from '../../../../shared/access';
import { Card } from '../../../../shared/form';
import { useFormat, useT } from '../../../../shared/i18n';
import { DateTimeInput } from '../../../../shared/inputs';
import { Button, StatusBadge, Switch } from '../../../../shared/ui';
import { editorMessages as m } from '../../lib/editor-messages';
import { productMessages } from '../../lib/messages';
import type { ListingValue } from '../../lib/product-form';

type Channel = { id: string; code: string; name: string; currency: string };

type AvailabilityCardProps = {
  channels: readonly Channel[];
  timeZone: string;
  canPublish: boolean;
  /** Price range of the product per channel (read-only, from the loaded product). */
  ranges: Readonly<Record<string, string>>;
  /** Channels whose variants hold prices: removing one deletes them. */
  priced: ReadonlySet<string>;
};

const blank = (channel: string): ListingValue => ({
  channel,
  is_published: false,
  published_at: '',
  unpublish_at: '',
  visible_in_listings: true,
  available_for_purchase_at: '',
});

// The current second, rounded up, so a time set a moment ago already counts as past.
const thisSecond = () => Math.ceil(Date.now() / 1000) * 1000;
const everySecond = (changed: () => void) => {
  const timer = setInterval(changed, 1000);
  return () => {
    clearInterval(timer);
  };
};

/** What the row in the form means for the channel right now, in one line. */
function useStatusLine(now: number) {
  const t = useT();
  const format = useFormat();
  return (row: ListingValue | undefined, priced: boolean): string => {
    if (!row) return t(m.availability.statusNotListed);
    if (!row.is_published) return t(m.availability.statusHidden);
    const time = (value: string) => (value === '' ? null : new Date(value).getTime());
    const from = time(row.published_at);
    const to = time(row.unpublish_at);
    const buyFrom = time(row.available_for_purchase_at);
    if (to !== null && to <= now) {
      return t(m.availability.statusExpired, { date: format.date(row.unpublish_at) });
    }
    if (from !== null && from > now) {
      return t(m.availability.statusScheduled, { date: format.date(row.published_at) });
    }
    if (buyFrom === null) return t(m.availability.statusNotForSale);
    if (buyFrom > now) {
      return t(m.availability.statusBuyLater, {
        date: format.date(row.available_for_purchase_at),
      });
    }
    return t(priced ? m.availability.statusVisible : m.availability.statusNoPrices);
  };
}

type ChannelRowProps = {
  channel: Channel;
  row: ListingValue | undefined;
  priced: boolean;
  range: string | undefined;
  timeZone: string;
  now: number;
  writable: boolean;
  publishable: boolean;
  /** The form has an error on this row, so its options are shown. */
  invalid: boolean;
  onSet: (row: ListingValue | null) => void;
};

function ChannelRow({
  channel,
  row,
  priced,
  range,
  timeZone,
  now,
  writable,
  publishable,
  invalid,
  onSet,
}: ChannelRowProps) {
  const t = useT();
  const id = useId();
  const status = useStatusLine(now);
  const [expanded, setExpanded] = useState(false);
  const open = expanded || invalid;
  const label = t(productMessages.channelLabel, { name: channel.name, code: channel.code });
  const change = (patch: Partial<ListingValue>) => {
    if (row) onSet({ ...row, ...patch });
  };
  const locked = !writable || !publishable;

  return (
    <li className="border-border flex flex-col gap-2 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 text-sm">
          <span className="block font-medium">{label}</span>
          <span className="text-muted-fg block text-xs">{status(row, priced)}</span>
        </span>
        <Switch
          aria-label={t(m.availability.visibleIn, { channel: label })}
          checked={row?.is_published ?? false}
          disabled={locked}
          onCheckedChange={(checked) => {
            const next = row ?? blank(channel.id);
            onSet({
              ...next,
              is_published: checked,
              // Without this date shoppers see the product but nobody can buy it (BR-F07-15).
              ...(checked && next.available_for_purchase_at === ''
                ? { available_for_purchase_at: new Date().toISOString() }
                : {}),
            });
          }}
        />
      </div>
      {!row && priced ? (
        <p role="status" className="text-warn-fg text-xs">
          {t(m.availability.removeWarning, { channel: label })}
        </p>
      ) : null}
      {row ? (
        <>
          <Button
            variant="ghost"
            size="sm"
            className="self-start px-1 underline"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => {
              setExpanded(!open);
            }}
          >
            {t(open ? m.availability.hideSchedule : m.availability.schedule)}
          </Button>
          {open ? (
            <div id={id} className="flex flex-col gap-2">
              {row.is_published ? (
                <>
                  <DateTimeInput
                    mode="datetime"
                    label={t(m.availability.publishOn)}
                    value={row.published_at}
                    timeZone={timeZone}
                    disabled={locked}
                    onChange={(value) => {
                      change({ published_at: value });
                    }}
                  />
                  <DateTimeInput
                    mode="datetime"
                    label={t(m.availability.unpublishOn)}
                    value={row.unpublish_at}
                    timeZone={timeZone}
                    disabled={locked}
                    onChange={(value) => {
                      change({ unpublish_at: value });
                    }}
                  />
                  <DateTimeInput
                    mode="datetime"
                    label={t(m.availability.buyFrom)}
                    value={row.available_for_purchase_at}
                    timeZone={timeZone}
                    disabled={locked}
                    onChange={(value) => {
                      change({ available_for_purchase_at: value });
                    }}
                  />
                  <p className="text-muted-fg text-xs">
                    {t(m.availability.timeZone, { timeZone })}
                  </p>
                </>
              ) : null}
              <div className="flex items-center justify-between gap-3 text-sm">
                <span id={`${id}-listings`}>{t(m.availability.inListings)}</span>
                <Switch
                  aria-label={t(m.availability.listIn, { channel: label })}
                  checked={row.visible_in_listings}
                  disabled={locked}
                  onCheckedChange={(checked) => {
                    change({ visible_in_listings: checked });
                  }}
                />
              </div>
              <p className="text-muted-fg text-xs">{t(m.availability.inListingsHelp)}</p>
              {range ? (
                <span>
                  <StatusBadge tone="neutral">
                    {t(m.availability.priceRange, { range })}
                  </StatusBadge>
                </span>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
      {writable ? (
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-fg self-start px-1 underline"
          aria-label={row ? t(m.availability.removeFrom, { channel: label }) : undefined}
          onClick={() => {
            onSet(row ? null : blank(channel.id));
          }}
        >
          {t(row ? m.availability.remove : m.availability.listHidden)}
        </Button>
      ) : null}
    </li>
  );
}

/** One switch per channel; dates and listing options behind a disclosure (§12.3.8). */
export function AvailabilityCard({
  channels,
  timeZone,
  canPublish,
  ranges,
  priced,
}: AvailabilityCardProps) {
  const t = useT();
  const readOnly = useReadOnly();
  const { control } = useFormContext();
  const { field, fieldState } = useController({ name: 'channel_listings', control });
  const rows = field.value as ListingValue[];
  const now = useSyncExternalStore(everySecond, thisSecond);
  const errors = fieldState.error as unknown as Record<number, unknown> | undefined;
  return (
    <Card
      id="availability"
      section={{ hue: 'delivery', icon: Globe }}
      title={t(m.cards.availability)}
      control={control}
      fields={['channel_listings']}
    >
      {channels.length === 0 ? (
        <p className="text-muted-fg text-sm">{t(m.availability.none)}</p>
      ) : null}
      {!canPublish ? (
        <p className="text-muted-fg text-xs">{t(m.availability.noPermission)}</p>
      ) : null}
      <ul className="flex flex-col">
        {channels.map((channel) => {
          const index = rows.findIndex((item) => item.channel === channel.id);
          return (
            <ChannelRow
              key={channel.id}
              channel={channel}
              row={rows[index]}
              priced={priced.has(channel.id)}
              range={ranges[channel.id]}
              timeZone={timeZone}
              now={now}
              writable={!readOnly}
              publishable={canPublish}
              invalid={index >= 0 && errors?.[index] !== undefined}
              onSet={(next) => {
                if (next === null) {
                  field.onChange(rows.filter((item) => item.channel !== channel.id));
                } else if (index >= 0) {
                  field.onChange(rows.map((item, at) => (at === index ? next : item)));
                } else {
                  field.onChange([...rows, next]);
                }
              }}
            />
          );
        })}
      </ul>
    </Card>
  );
}
