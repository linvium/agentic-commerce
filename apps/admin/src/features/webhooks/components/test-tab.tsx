import { callOperation } from '@commerce/api-client';
import {
  webhookEndpointSendTest,
  webhookSimulate,
  type WebhookEndpoint,
} from '@commerce/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useT } from '../../../shared/i18n';
import {
  SettingsField,
  SettingsPageBody,
  SettingsRow,
  SettingsSection,
} from '../../../shared/settings';
import { Button, ErrorPanel, Input, StatusBadge } from '../../../shared/ui';
import { invalidateWebhooks } from '../api/queries';
import { useEnvironment } from '../hooks/use-environment';
import { webhookMessages as m } from '../lib/messages';
import { bodyText, CodeBlock, headerText, jsonText } from './code-block';
import { EventSelect } from './event-select';

/** §12.3 a test message to the address, and the preview of what an event would send. */
export function TestTab({ endpoint, writable }: { endpoint: WebhookEndpoint; writable: boolean }) {
  // The first event the endpoint names itself; a wildcard names none.
  const first = endpoint.subscriptions.find(({ event_type: event }) => !event.endsWith('*'));
  const [event, setEvent] = useState(first?.event_type ?? '');
  return (
    <SettingsPageBody>
      {writable ? <SendTest id={endpoint.id} event={event} onEvent={setEvent} /> : null}
      <Preview id={endpoint.id} event={event} onEvent={setEvent} />
    </SettingsPageBody>
  );
}

type TestProps = { id: string; event: string; onEvent: (event: string) => void };

function EventField({ event, onEvent }: Omit<TestProps, 'id'>) {
  const t = useT();
  const id = useId();
  return (
    <SettingsField id={id} label={t(m.test.event)}>
      {(control) => (
        <EventSelect {...control} label={t(m.test.event)} value={event} onChange={onEvent} />
      )}
    </SettingsField>
  );
}

function SendTest({ id, event, onEvent }: TestProps) {
  const t = useT();
  const queryClient = useQueryClient();
  const { client } = useEnvironment();
  const test = useMutation({
    mutationFn: () => callOperation(client, webhookEndpointSendTest, { id, event_type: event }),
    onSuccess: () => invalidateWebhooks(queryClient),
  });
  const result = test.data;
  return (
    <SettingsSection title={t(m.test.title)} description={t(m.test.help)}>
      <SettingsRow>
        <EventField event={event} onEvent={onEvent} />
        <div>
          <Button
            variant="primary"
            disabled={event === '' || test.isPending}
            onClick={() => {
              test.mutate();
            }}
          >
            {t(test.isPending ? m.test.sending : m.test.send)}
          </Button>
        </div>
        {test.isError ? <ErrorPanel error={test.error} /> : null}
        {result ? (
          <div role="status" className="flex flex-col gap-2 text-sm">
            <span className="flex flex-wrap items-center gap-3">
              <StatusBadge tone={result.status === 'succeeded' ? 'ok' : 'bad'}>
                {t(result.status === 'succeeded' ? m.test.ok : m.test.bad)}
              </StatusBadge>
              <span className="num">{result.response_status ?? t(m.test.noAnswer)}</span>
              {result.duration_ms === null ? null : (
                <span className="num text-muted-fg">{t(m.ms, { ms: result.duration_ms })}</span>
              )}
            </span>
            {result.response_body ? (
              <CodeBlock label={t(m.delivery.responseBody)} text={bodyText(result.response_body)} />
            ) : null}
          </div>
        ) : null}
      </SettingsRow>
    </SettingsSection>
  );
}

function Preview({ id, event, onEvent }: TestProps) {
  const t = useT();
  const field = useId();
  const { client } = useEnvironment();
  const [eventId, setEventId] = useState('');
  const real = eventId.trim();
  const preview = useMutation({
    mutationFn: () =>
      callOperation(client, webhookSimulate, {
        endpoint_id: id,
        ...(real === '' ? { event_type: event } : { event_id: real }),
      }),
  });
  const result = preview.data;
  const unmet = result?.filter_results.filter((filter) => !filter.matched) ?? [];
  const wouldSend = result !== undefined && result.matched_subscriptions.length > 0;
  return (
    <SettingsSection title={t(m.test.previewTitle)} description={t(m.test.previewHelp)}>
      <SettingsRow>
        <EventField event={event} onEvent={onEvent} />
        <SettingsField
          id={field}
          label={t(m.test.eventId)}
          error={preview.isError && real !== '' ? t(m.test.eventIdUnknown) : undefined}
        >
          {(control) => (
            <Input
              {...control}
              className="num"
              value={eventId}
              onChange={(change) => {
                setEventId(change.target.value);
                preview.reset();
              }}
            />
          )}
        </SettingsField>
        <div>
          <Button
            disabled={(event === '' && real === '') || preview.isPending}
            onClick={() => {
              preview.mutate();
            }}
          >
            {t(m.test.preview)}
          </Button>
        </div>
        {preview.isError && real === '' ? <ErrorPanel error={preview.error} /> : null}
        {result ? (
          <div className="flex flex-col gap-3 text-sm">
            <p role="status" className={wouldSend ? 'text-ok-fg' : 'text-warn-fg'}>
              {t(
                wouldSend
                  ? m.test.wouldSend
                  : result.filter_results.length === 0
                    ? m.test.notSubscribed
                    : m.test.wouldNotSend,
              )}
            </p>
            {unmet.length === 0 ? null : (
              <ul>
                {unmet.map((filter) => (
                  <li key={filter.event_type}>
                    {t(m.test.notMet, {
                      event: filter.event_type,
                      conditions: filter.failed_conditions.join(', '),
                    })}
                  </li>
                ))}
              </ul>
            )}
            <h3 className="text-muted-fg text-xs">{t(m.test.headers)}</h3>
            <CodeBlock
              label={t(m.test.headers)}
              text={headerText(result.signature_headers_preview)}
            />
            <h3 className="text-muted-fg flex justify-between text-xs">
              {t(m.test.message)}
              <span className="num">{t(m.test.bytes, { count: result.payload_bytes })}</span>
            </h3>
            <CodeBlock label={t(m.test.message)} text={jsonText(result.payload_preview)} />
          </div>
        ) : null}
      </SettingsRow>
    </SettingsSection>
  );
}
