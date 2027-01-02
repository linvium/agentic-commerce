import { callOperation } from '@commerce/api-client';
import { webhookDeliveryRetry, type WebhookDeliveryDetail } from '@commerce/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileJson, History, Send } from 'lucide-react';
import { useState } from 'react';
import { useAccess } from '../../../shared/access';
import { KeyValue, KeyValueList, SectionCard, SheetSkeleton } from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import {
  Button,
  CopyButton,
  ErrorPanel,
  Sheet,
  StatusBadge,
  useFailureToast,
  useToast,
} from '../../../shared/ui';
import { deliveryQuery, invalidateWebhooks } from '../api/queries';
import { useEnvironment } from '../hooks/use-environment';
import { webhookMessages as m } from '../lib/messages';
import { deliveryError, DELIVERY_TONE, isFinished } from '../lib/present';
import { bodyText, CodeBlock, headerText, jsonText } from './code-block';

/** §12.3 one delivery: how it ended, every attempt with the answer, and the message itself. */
export function DeliverySheet({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const failed = useFailureToast();
  const queryClient = useQueryClient();
  const { can } = useAccess();
  const { client } = useEnvironment();
  const found = useQuery(deliveryQuery(client, id));
  const delivery = found.data;
  const [busy, setBusy] = useState(false);
  const retry = async () => {
    setBusy(true);
    try {
      await callOperation(client, webhookDeliveryRetry, { id });
      toast.show({ message: t(m.delivery.retried) });
      onClose();
    } catch (error) {
      failed(error);
    } finally {
      setBusy(false);
    }
    await invalidateWebhooks(queryClient);
  };
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="md"
      title={delivery?.event_type ?? t(m.delivery.title)}
      {...(delivery && isFinished(delivery.status) && can('webhooks:replay')
        ? {
            footer: (
              <Button variant="primary" disabled={busy} onClick={() => void retry()}>
                {t(m.delivery.retry)}
              </Button>
            ),
          }
        : {})}
    >
      {found.isError ? (
        <ErrorPanel error={found.error} onRetry={() => void found.refetch()} />
      ) : null}
      {found.isPending ? <SheetSkeleton /> : null}
      {delivery ? <DeliveryDetail delivery={delivery} /> : null}
    </Sheet>
  );
}

function DeliveryDetail({ delivery }: { delivery: WebhookDeliveryDetail }) {
  const t = useT();
  const format = useFormat();
  const payload = delivery.payload === null ? null : jsonText(delivery.payload);
  return (
    <div className="flex flex-col gap-4">
      <SectionCard
        hue="delivery"
        icon={Send}
        title={t(m.delivery.summary)}
        aside={
          <StatusBadge tone={DELIVERY_TONE[delivery.status]}>
            {t(m.deliveries.statuses[delivery.status])}
          </StatusBadge>
        }
      >
        <KeyValueList>
          <KeyValue label={t(m.deliveries.time)}>{format.dateTime(delivery.created_at)}</KeyValue>
          <KeyValue label={t(m.deliveries.kind)}>{t(m.deliveries.kinds[delivery.kind])}</KeyValue>
          {delivery.subject_id ? (
            <KeyValue label={t(m.deliveries.subject)} mono>
              {delivery.subject_id}
            </KeyValue>
          ) : null}
          {delivery.next_attempt_at ? (
            <KeyValue label={t(m.deliveries.next)}>
              {format.dateTime(delivery.next_attempt_at)}
            </KeyValue>
          ) : null}
          <KeyValue label={t(m.overview.id)} mono>
            {delivery.id}
          </KeyValue>
        </KeyValueList>
      </SectionCard>
      <SectionCard hue="neutral" icon={History} title={t(m.delivery.attempts)}>
        {delivery.attempts.length === 0 ? (
          <p className="text-muted-fg px-4 py-3">{t(m.delivery.noAttempts)}</p>
        ) : (
          <ul className="divide-border divide-y">
            {[...delivery.attempts].reverse().map((attempt) => (
              <Attempt key={attempt.attempt_number} attempt={attempt} />
            ))}
          </ul>
        )}
      </SectionCard>
      <SectionCard
        hue="neutral"
        icon={FileJson}
        title={t(m.delivery.payload)}
        {...(payload === null
          ? {}
          : { aside: <CopyButton text={payload} label={t(m.delivery.copyPayload)} /> })}
      >
        <div className="px-4 py-3">
          {payload === null ? (
            <p className="text-muted-fg">{t(m.delivery.noPayload)}</p>
          ) : (
            <CodeBlock label={t(m.delivery.payload)} text={payload} />
          )}
        </div>
      </SectionCard>
    </div>
  );
}

function Attempt({ attempt }: { attempt: WebhookDeliveryDetail['attempts'][number] }) {
  const t = useT();
  const format = useFormat();
  const [open, setOpen] = useState(false);
  const error = deliveryError(attempt.error_kind);
  return (
    <li className="flex flex-col gap-3 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium">
          {t(m.delivery.attempt, { number: attempt.attempt_number })}
        </span>
        <StatusBadge tone={error ? 'bad' : 'ok'}>
          {[
            ...(attempt.response_status === null ? [] : [String(attempt.response_status)]),
            ...(error ? [t(error)] : []),
          ].join(' ')}
        </StatusBadge>
        {attempt.duration_ms === null ? null : (
          <span className="num text-muted-fg">{t(m.ms, { ms: attempt.duration_ms })}</span>
        )}
        <time className="text-muted-fg text-xs" dateTime={attempt.started_at}>
          {format.dateTime(attempt.started_at)}
        </time>
        <Button
          size="sm"
          className="ml-auto"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
        >
          {t(m.test.details)}
        </Button>
      </div>
      {attempt.error_message ? (
        <p className="text-muted-fg text-xs">{attempt.error_message}</p>
      ) : null}
      {open ? (
        <div className="flex flex-col gap-3">
          {(
            [
              [m.delivery.requestHeaders, headerText(attempt.request_headers)],
              [m.delivery.responseHeaders, headerText(attempt.response_headers ?? {})],
              [m.delivery.responseBody, bodyText(attempt.response_body ?? '')],
            ] as const
          ).map(([label, text]) =>
            text === '' ? null : (
              <div key={label.key} className="flex flex-col gap-1">
                <h3 className="text-muted-fg text-xs">{t(label)}</h3>
                <CodeBlock label={t(label)} text={text} />
              </div>
            ),
          )}
        </div>
      ) : null}
    </li>
  );
}
