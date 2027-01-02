import type { WebhookEndpointWithStats } from '@commerce/contracts';
import { Activity, Radio, Webhook } from 'lucide-react';
import { DetailPageBody, KeyValue, KeyValueList, SectionCard } from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import { Button } from '../../../shared/ui';
import { webhookMessages as m } from '../lib/messages';
import { disabledReason, rateClass } from '../lib/present';
import { SigningSecret } from './signing-secret';

type OverviewTabProps = {
  endpoint: WebhookEndpointWithStats;
  writable: boolean;
  /** With `true` the events since it was disabled are sent too. */
  onReenable: (replay: boolean) => void;
};

/** §12.3 the state of an endpoint, its last day, its events and the signing secret. */
export function OverviewTab({ endpoint, writable, onReenable }: OverviewTabProps) {
  const t = useT();
  const format = useFormat();
  const { deliveries, success_rate: rate, p95_ms: p95 } = endpoint.stats_24h;
  const when = (moment: string | null) =>
    moment === null ? t(m.noDeliveries) : format.relative(moment);
  return (
    <DetailPageBody
      main={
        <>
          {endpoint.status === 'disabled' ? (
            <DisabledBanner endpoint={endpoint} writable={writable} onReenable={onReenable} />
          ) : null}
          {endpoint.status === 'paused' ? (
            <p role="status" className="bg-warn-bg text-warn-fg rounded-lg px-4 py-3 text-sm">
              {t(m.overview.pausedTitle)}
            </p>
          ) : null}
          <SectionCard hue="neutral" icon={Activity} title={t(m.overview.health)}>
            <KeyValueList>
              <KeyValue label={t(m.overview.deliveries)} mono>
                {format.number(deliveries)}
              </KeyValue>
              <KeyValue label={t(m.overview.success)} mono>
                {rate === null ? (
                  t(m.noDeliveries)
                ) : (
                  <span className={rateClass(rate)}>{format.percent(rate)}</span>
                )}
              </KeyValue>
              {p95 === null ? null : (
                <KeyValue label={t(m.columns.p95)} mono>
                  {t(m.ms, { ms: p95 })}
                </KeyValue>
              )}
              <KeyValue label={t(m.overview.lastSuccess)}>
                {when(endpoint.last_success_at)}
              </KeyValue>
              <KeyValue label={t(m.overview.lastFailure)}>
                {when(endpoint.last_failure_at)}
              </KeyValue>
              {endpoint.failing_since ? (
                <KeyValue label={t(m.overview.failingSince)} className="text-bad-fg">
                  {format.dateTime(endpoint.failing_since)}
                </KeyValue>
              ) : null}
            </KeyValueList>
          </SectionCard>
          <SectionCard hue="neutral" icon={Radio} title={t(m.overview.events)}>
            <ul className="divide-border divide-y">
              {endpoint.subscriptions.map(({ event_type: event, filter }) => (
                <li key={event} className="flex items-center justify-between gap-3 px-4 py-2">
                  <code className="text-xs">{event}</code>
                  {filter ? (
                    <span className="text-muted-fg text-xs">{t(m.overview.filtered)}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </SectionCard>
        </>
      }
      rail={
        <>
          <SectionCard hue="neutral" icon={Webhook} title={t(m.overview.details)}>
            <KeyValueList>
              <KeyValue label={t(m.columns.url)} mono>
                <span className="break-all">{endpoint.target_url}</span>
              </KeyValue>
              {endpoint.description ? (
                <KeyValue label={t(m.form.description)}>{endpoint.description}</KeyValue>
              ) : null}
              <KeyValue label={t(m.columns.kind)}>{t(m.kinds[endpoint.kind])}</KeyValue>
              <KeyValue label={t(m.columns.created)}>
                {format.dateTime(endpoint.created_at)}
              </KeyValue>
              <KeyValue label={t(m.overview.id)} mono>
                {endpoint.id}
              </KeyValue>
            </KeyValueList>
          </SectionCard>
          <SigningSecret endpoint={endpoint} writable={writable} />
        </>
      }
    />
  );
}

function DisabledBanner({ endpoint, writable, onReenable }: OverviewTabProps) {
  const t = useT();
  const format = useFormat();
  const reason = disabledReason(endpoint.disabled_reason);
  return (
    <div role="alert" className="bg-bad-bg text-bad-fg flex flex-col gap-3 rounded-lg px-4 py-3">
      <div className="text-sm">
        <p className="font-medium">{t(m.overview.disabledTitle)}</p>
        <p>
          {[
            ...(reason ? [t(reason)] : []),
            ...(endpoint.disabled_at
              ? [t(m.overview.since, { date: format.dateTime(endpoint.disabled_at) })]
              : []),
          ].join(' ')}
        </p>
      </div>
      {writable ? (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            onClick={() => {
              onReenable(true);
            }}
          >
            {t(m.overview.reenableReplay)}
          </Button>
          <Button
            onClick={() => {
              onReenable(false);
            }}
          >
            {t(m.overview.reenable)}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
