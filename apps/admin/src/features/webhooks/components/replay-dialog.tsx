import { ApiRequestError, callOperation } from '@commerce/api-client';
import { webhookReplayJobCreate } from '@commerce/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useT, type MessageDescriptor } from '../../../shared/i18n';
import { SettingsField } from '../../../shared/settings';
import {
  Button,
  DatePicker,
  Dialog,
  RadioGroup,
  RadioGroupItem,
  useToast,
} from '../../../shared/ui';
import { invalidateWebhooks } from '../api/queries';
import { useEnvironment } from '../hooks/use-environment';
import { webhookMessages as m } from '../lib/messages';
import { dayStart } from '../lib/search';
import { EventSelect } from './event-select';

const SOURCES = ['deliveries', 'events'] as const;
type Source = (typeof SOURCES)[number];

const isoDay = (date: Date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');

/** §12.3 "Replay range…": what an endpoint missed in a period is sent to it again. */
export function ReplayDialog({
  endpointId,
  onClose,
  onStarted,
}: {
  endpointId: string;
  onClose: () => void;
  onStarted: () => void;
}) {
  const t = useT();
  const id = useId();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { client } = useEnvironment();
  const [source, setSource] = useState<Source>('deliveries');
  const [from, setFrom] = useState(() => isoDay(new Date()));
  const [to, setTo] = useState(() => isoDay(new Date()));
  const [event, setEvent] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<MessageDescriptor | null>(null);

  const start = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await callOperation(client, webhookReplayJobCreate, {
        endpoint_id: endpointId,
        selector: {
          source,
          from: dayStart(from),
          to: dayStart(to, 1),
          ...(source === 'deliveries' ? { statuses: ['failed', 'discarded'] } : {}),
          ...(event === '' ? {} : { event_types: [event] }),
        },
      });
      toast.show({ message: t(m.replay.started) });
      void invalidateWebhooks(queryClient);
      onClose();
      onStarted();
    } catch (error) {
      const code = error instanceof ApiRequestError ? error.code : null;
      setProblem(
        code === 'TOO_MANY_ITEMS'
          ? m.replay.problemMany
          : code === 'INVALID'
            ? m.replay.problemRange
            : m.problems.failed,
      );
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      title={t(m.replay.title)}
      description={t(m.replay.body)}
      footer={
        <>
          <Button disabled={busy} onClick={onClose}>
            {t(m.actions.cancel)}
          </Button>
          <Button
            variant="primary"
            disabled={busy || from === '' || to === '' || to < from}
            onClick={() => void start()}
          >
            {t(m.replay.confirm)}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <RadioGroup
          aria-label={t(m.replay.source)}
          value={source}
          onValueChange={(next) => {
            setSource(next as Source);
          }}
        >
          {SOURCES.map((value) => (
            <label key={value} htmlFor={`${id}-${value}`} className="flex gap-2 text-sm">
              <RadioGroupItem id={`${id}-${value}`} value={value} className="mt-0.5" />
              <span>
                <span className="font-medium">{t(m.replay.sources[value])}</span>
                <span className="text-muted-fg block text-xs">{t(m.replay.sourceHelp[value])}</span>
              </span>
            </label>
          ))}
        </RadioGroup>
        <div className="grid gap-4 sm:grid-cols-2">
          <SettingsField id={`${id}-from`} label={t(m.deliveries.from)}>
            {(control) => <DatePicker {...control} value={from} onChange={setFrom} />}
          </SettingsField>
          <SettingsField id={`${id}-to`} label={t(m.deliveries.to)}>
            {(control) => <DatePicker {...control} value={to} onChange={setTo} />}
          </SettingsField>
        </div>
        <SettingsField id={`${id}-event`} label={t(m.replay.event)}>
          {(control) => (
            <EventSelect
              {...control}
              label={t(m.replay.event)}
              noneLabel={t(m.deliveries.anyEvent)}
              value={event}
              onChange={setEvent}
            />
          )}
        </SettingsField>
        {problem ? (
          <p role="alert" className="text-bad-fg text-sm">
            {t(problem)}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
