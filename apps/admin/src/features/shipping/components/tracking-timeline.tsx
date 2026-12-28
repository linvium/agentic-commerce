import { callOperation, type ApiClientOptions } from '@commerce/api-client';
import { shipmentTrackingRefresh, type ShipmentTrackingEvent } from '@commerce/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Truck } from 'lucide-react';
import { Fragment, useState } from 'react';
import {
  SectionCard,
  Timeline,
  TimelineDay,
  TimelineEntry,
  TimelineRowsShape,
} from '../../../shared/detail';
import { useFormat, useT, type MessageDescriptor } from '../../../shared/i18n';
import {
  Button,
  ErrorPanel,
  Sheet,
  StatusBadge,
  Switch,
  type StatusTone,
} from '../../../shared/ui';
import { trackingEventsQuery } from '../api/queries';
import { apiCode, apiMessage } from '../lib/api-message';
import { shipmentMessages as m } from '../lib/shipment-messages';
import { TRACKING_STATUS } from '../lib/tracking-status';
import type { TrackingTarget } from '../lib/types';
import { TrackingEventDialog } from './tracking-event-dialog';

type Client = ApiClientOptions & { environmentId: string };

const REFRESH_PROBLEM: Partial<Record<string, MessageDescriptor>> = {
  CAPABILITY_NOT_SUPPORTED: m.timeline.refreshUnsupported,
  RATE_LIMITED: m.timeline.refreshTooSoon,
};

const placeOf = (event: ShipmentTrackingEvent) =>
  [event.location?.facility, event.location?.city, event.location?.country]
    .filter((part) => part)
    .join(', ');

const STATUS_HUE: Partial<Record<StatusTone, 'bad'>> = { bad: 'bad' };

function TrackingEntry({
  event,
  raw,
  last,
}: {
  event: ShipmentTrackingEvent;
  raw: boolean;
  last: boolean;
}) {
  const t = useT();
  const format = useFormat();
  const status = TRACKING_STATUS[event.status];
  const place = placeOf(event);
  const text = event.description ?? event.raw_status_text;
  return (
    <TimelineEntry
      icon={Truck}
      hue={STATUS_HUE[status.tone] ?? 'delivery'}
      title={<StatusBadge tone={status.tone}>{t(status.label)}</StatusBadge>}
      time={format.time(event.occurred_at, 'short')}
      dateTime={event.occurred_at}
      last={last}
    >
      {event.exception_reason ? <p>{t(m.reasons[event.exception_reason])}</p> : null}
      {text ? <p className="break-words">{text}</p> : null}
      {place === '' ? null : <p className="text-muted-fg">{place}</p>}
      <p className="text-muted-fg text-xs">{t(m.sources[event.source])}</p>
      {raw && event.raw_status_code ? (
        <code className="text-muted-fg text-xs break-all">{event.raw_status_code}</code>
      ) : null}
    </TimelineEntry>
  );
}

/** §12.10 the tracking timeline: newest first, a refresh at the carrier and manual statuses. */
export function TrackingTimeline({
  client,
  target,
  canRefresh,
  canAdd,
}: {
  client: Client;
  target: TrackingTarget;
  /** A label whose carrier may still have news. */
  canRefresh: boolean;
  /** `orders:fulfill` and a shipment that takes statuses. */
  canAdd: boolean;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const events = useQuery(trackingEventsQuery(client, client.environmentId, target));
  const [raw, setRaw] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);

  const refresh = async (labelId: string) => {
    setBusy(true);
    setNote(null);
    try {
      const result = await callOperation(client, shipmentTrackingRefresh, { label_id: labelId });
      setNote({ text: t(m.timeline.refreshed, { count: result.ingested }), bad: false });
      await queryClient.invalidateQueries();
    } catch (error) {
      const known = REFRESH_PROBLEM[apiCode(error) ?? ''];
      setNote({
        text: known ? t(known) : apiMessage(error, t(m.timeline.refreshFailed)),
        bad: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const format = useFormat();
  const items = events.data?.events ?? [];
  const hasRaw = items.some((event) => event.source !== 'manual' && event.raw_status_code !== null);
  return (
    <>
      <SectionCard
        hue="neutral"
        icon={Clock}
        title={t(m.timeline.title)}
        loading={events.isPending}
        skeleton={<TimelineRowsShape rows={3} />}
      >
        {events.isError ? (
          <div className="p-4">
            <ErrorPanel
              error={events.error}
              onRetry={() => {
                void events.refetch();
              }}
            />
          </div>
        ) : items.length === 0 ? (
          <p className="text-muted-fg px-4 py-3">{t(m.timeline.empty)}</p>
        ) : (
          <Timeline label={t(m.timeline.title)}>
            {items.map((event, index) => {
              const day = format.date(event.occurred_at, 'full');
              const previous = items[index - 1];
              const next = items[index + 1];
              return (
                <Fragment
                  key={`${event.tracking_number}:${event.occurred_at}:${event.received_at}`}
                >
                  {previous && format.date(previous.occurred_at, 'full') === day ? null : (
                    <TimelineDay>{day}</TimelineDay>
                  )}
                  <TrackingEntry
                    event={event}
                    raw={raw}
                    last={!next || format.date(next.occurred_at, 'full') !== day}
                  />
                </Fragment>
              );
            })}
          </Timeline>
        )}
        {hasRaw || note || canAdd || (canRefresh && 'label_id' in target) ? (
          <div className="border-border flex flex-col gap-3 border-t px-4 py-3">
            {hasRaw ? (
              <label className="flex items-center gap-2">
                <Switch checked={raw} onCheckedChange={setRaw} />
                <span>{t(m.timeline.raw)}</span>
              </label>
            ) : null}
            {note ? (
              <p
                role={note.bad ? 'alert' : 'status'}
                className={note.bad ? 'text-bad-fg' : undefined}
              >
                {note.text}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {canAdd ? (
                <Button
                  onClick={() => {
                    setAdding(true);
                  }}
                >
                  {t(m.timeline.add)}
                </Button>
              ) : null}
              {canRefresh && 'label_id' in target ? (
                <Button disabled={busy} onClick={() => void refresh(target.label_id)}>
                  {t(m.timeline.refresh)}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </SectionCard>
      {adding ? (
        <TrackingEventDialog
          client={client}
          target={target}
          onClose={() => {
            setAdding(false);
          }}
        />
      ) : null}
    </>
  );
}

/** The tracking number with its copy button and the carrier's own page. */
export function TrackingNumber({ number, url }: { number: string | null; url: string | null }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  if (number === null) return <p className="text-muted-fg text-sm">{t(m.sheet.noNumber)}</p>;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="num font-medium break-all">{number}</span>
      <Button
        size="sm"
        onClick={() => {
          void navigator.clipboard.writeText(number).then(() => {
            setCopied(true);
          });
        }}
      >
        {t(copied ? m.sheet.copied : m.sheet.copy)}
      </Button>
      {url ? (
        <a className="underline underline-offset-2" href={url} target="_blank" rel="noreferrer">
          {t(m.sheet.openTracking)}
        </a>
      ) : null}
    </div>
  );
}

/** Track on an order's fulfillment card (§12.8): the timeline over the order page. */
export function TrackingSheet({
  client,
  target,
  number,
  url,
  canRefresh,
  canAdd,
  onClose,
}: {
  client: Client;
  target: TrackingTarget;
  number: string | null;
  url: string | null;
  canRefresh: boolean;
  canAdd: boolean;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t(m.timeline.sheet)}
    >
      <div className="flex flex-col gap-4">
        <TrackingNumber number={number} url={url} />
        <TrackingTimeline client={client} target={target} canRefresh={canRefresh} canAdd={canAdd} />
      </div>
    </Sheet>
  );
}
