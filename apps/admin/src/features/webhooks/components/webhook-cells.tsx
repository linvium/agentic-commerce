import type { WebhookEndpointWithStats } from '@commerce/contracts';
import { useFormat, useT } from '../../../shared/i18n';
import { StatusBadge } from '../../../shared/ui';
import { webhookMessages as m } from '../lib/messages';
import { disabledReason, ENDPOINT_TONE, lastDeliveryAt, rateClass } from '../lib/present';

type CellProps = { webhook: WebhookEndpointWithStats };
const EVENTS_SHOWN = 2;

/** The host first: it says where the events go, the rest of the address is in the tooltip. */
export function UrlCell({ webhook }: CellProps) {
  const url = new URL(webhook.target_url);
  return (
    <span className="block max-w-72 truncate" title={webhook.target_url}>
      <span className="font-medium">{url.host}</span>
      <span className="text-muted-fg">{url.pathname === '/' ? '' : url.pathname}</span>
    </span>
  );
}

export function EventsCell({ webhook }: CellProps) {
  const t = useT();
  const events = webhook.subscriptions.map((subscription) => subscription.event_type);
  return (
    <span className="flex items-center gap-1" title={events.join(', ')}>
      {events.slice(0, EVENTS_SHOWN).map((event) => (
        <code key={event} className="bg-subtle rounded px-1.5 py-0.5 text-xs">
          {event}
        </code>
      ))}
      {events.length > EVENTS_SHOWN ? (
        <span className="text-muted-fg text-xs">
          {t(m.moreEvents, { count: events.length - EVENTS_SHOWN })}
        </span>
      ) : null}
    </span>
  );
}

export function WebhookStatusCell({ webhook }: CellProps) {
  const t = useT();
  const reason = disabledReason(webhook.disabled_reason);
  return (
    <span {...(reason ? { title: t(reason) } : {})}>
      <StatusBadge tone={ENDPOINT_TONE[webhook.status]}>
        {t(m.statuses[webhook.status])}
      </StatusBadge>
    </span>
  );
}

export function RateCell({ webhook }: CellProps) {
  const t = useT();
  const format = useFormat();
  const { success_rate: rate } = webhook.stats_24h;
  return rate === null ? (
    <span className="text-muted-fg">{t(m.noDeliveries)}</span>
  ) : (
    <span className={`num ${rateClass(rate)}`}>{format.percent(rate)}</span>
  );
}

export function LatencyCell({ webhook }: CellProps) {
  const t = useT();
  const { p95_ms: ms } = webhook.stats_24h;
  return ms === null ? null : <span className="num">{t(m.ms, { ms })}</span>;
}

export function LastDeliveryCell({ webhook }: CellProps) {
  const t = useT();
  const format = useFormat();
  const last = lastDeliveryAt(webhook);
  return last === null ? (
    <span className="text-muted-fg">{t(m.noDeliveries)}</span>
  ) : (
    <>{format.relative(last)}</>
  );
}
