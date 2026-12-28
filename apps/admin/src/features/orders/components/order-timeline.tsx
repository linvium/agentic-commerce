import { ApiRequestError, callOperation, type ApiClientOptions } from '@commerce/api-client';
import { orderAddNote, orderDeleteNote, type OrderEvent } from '@commerce/contracts';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { Clock, MessageSquare } from 'lucide-react';
import { Fragment, Suspense, useState } from 'react';
import {
  Chip,
  SectionCard,
  Timeline,
  TimelineDay,
  TimelineEntry,
  TimelineRowsShape,
} from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import { Button, Checkbox, Input, StatusBadge } from '../../../shared/ui';
import { orderTimelineQuery } from '../api/queries';
import { eventLook, newestFirst } from '../lib/timeline';
import { orderMessages as m } from '../messages';

type Props = {
  client: ApiClientOptions & { environmentId: string };
  orderId: string;
  canNote: boolean;
  /** Only the staff notes, for a draft: every change of a draft is an event of its own. */
  notesOnly?: boolean;
};

const EVENT_LABELS: Record<string, (typeof m.timeline.events)[keyof typeof m.timeline.events]> =
  m.timeline.events;

const ACTOR_LABELS: Record<string, (typeof m.timeline.actors)[keyof typeof m.timeline.actors]> =
  m.timeline.actors;

const isAutomatic = (entry: OrderEvent) =>
  (entry.data as { automatic?: unknown } | null)?.automatic === true;

function riskOf(entry: OrderEvent) {
  const data = entry.data as { level?: unknown; score?: unknown } | null;
  const level = data?.level;
  if (level !== 'low' && level !== 'medium' && level !== 'high') return null;
  return { level, score: data?.score === undefined ? null : Number(data.score) } as const;
}

/** The order timeline (§5.4) with the note composer (slice F18.1); it loads on its own. */
export function OrderTimeline(props: Props) {
  const t = useT();
  const notesOnly = props.notesOnly ?? false;
  return (
    <Suspense
      fallback={
        <SectionCard
          hue="neutral"
          icon={notesOnly ? MessageSquare : Clock}
          title={t(notesOnly ? m.timeline.notes : m.timeline.title)}
          loading
          skeleton={<TimelineRowsShape rows={notesOnly ? 1 : 4} />}
        />
      }
    >
      <TimelineCard {...props} />
    </Suspense>
  );
}

function TimelineCard({ client, orderId, canNote, notesOnly = false }: Props) {
  const t = useT();
  const format = useFormat();
  const queryClient = useQueryClient();
  const { data: timeline } = useSuspenseQuery(
    orderTimelineQuery(
      client,
      client.environmentId,
      orderId,
      notesOnly ? ['note_added'] : undefined,
    ),
  );
  const [message, setMessage] = useState('');
  const [visible, setVisible] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const refresh = () => queryClient.invalidateQueries();

  const run = async (action: () => Promise<unknown>, after?: () => void) => {
    setProblem(null);
    try {
      await action();
      after?.();
      await refresh();
    } catch (error) {
      const first = error instanceof ApiRequestError ? error.body?.errors[0] : undefined;
      setProblem(first?.message ?? t(m.timeline.noteFailed));
    }
  };

  const entries = newestFirst(timeline.items);
  const actorOf = (type: string) =>
    ACTOR_LABELS[type] ? t(ACTOR_LABELS[type]) : type.replaceAll('_', ' ');
  const addNote = () => {
    void run(
      () =>
        callOperation(client, orderAddNote, {
          id: orderId,
          message: message.trim(),
          is_customer_visible: visible,
          notify_customer: false,
        }),
      () => {
        setMessage('');
        setVisible(false);
      },
    );
  };
  return (
    <SectionCard
      hue="neutral"
      icon={notesOnly ? MessageSquare : Clock}
      title={t(notesOnly ? m.timeline.notes : m.timeline.title)}
      count={entries.length > 0 ? t(m.timeline.count, { count: entries.length }) : null}
    >
      {canNote ? (
        <form
          className="border-border flex flex-wrap items-center gap-2.5 border-b px-4 py-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (message.trim() !== '') addNote();
          }}
        >
          <Input
            aria-label={t(m.timeline.notePlaceholder)}
            placeholder={t(m.timeline.notePlaceholder)}
            className="min-w-52 flex-1"
            maxLength={5000}
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
            }}
          />
          <span className="text-muted-fg flex items-center gap-2">
            <Checkbox
              id="order-note-visible"
              checked={visible}
              onCheckedChange={(value) => {
                setVisible(value);
              }}
            />
            <label htmlFor="order-note-visible">{t(m.timeline.customerVisible)}</label>
          </span>
          <Button type="submit" disabled={message.trim() === ''}>
            {t(m.timeline.addNote)}
          </Button>
        </form>
      ) : null}
      {problem ? (
        <p role="alert" className="text-bad-fg px-4 pt-3">
          {problem}
        </p>
      ) : null}
      {entries.length === 0 ? (
        notesOnly ? null : (
          <p className="text-muted-fg px-4 py-3">{t(m.timeline.empty)}</p>
        )
      ) : (
        <Timeline label={t(notesOnly ? m.timeline.notes : m.timeline.title)}>
          {entries.map((entry, index) => {
            const look = eventLook(entry.type);
            const day = format.date(entry.occurred_at, 'full');
            const previous = entries[index - 1];
            const next = entries[index + 1];
            const risk = entry.type === 'risk_assessed' ? riskOf(entry) : null;
            return (
              <Fragment key={entry.id}>
                {previous && format.date(previous.occurred_at, 'full') === day ? null : (
                  <TimelineDay>{day}</TimelineDay>
                )}
                <TimelineEntry
                  icon={look.icon}
                  hue={look.hue}
                  time={format.time(entry.occurred_at, 'short')}
                  dateTime={entry.occurred_at}
                  last={!next || format.date(next.occurred_at, 'full') !== day}
                  title={
                    <>
                      <span>{t(EVENT_LABELS[entry.type] ?? m.timeline.events.other)}</span>
                      {risk ? (
                        <Chip hue="risk">
                          {t(m.risk.level[risk.level])}
                          {risk.score === null
                            ? null
                            : ` · ${t(m.risk.score, { score: risk.score })}`}
                        </Chip>
                      ) : null}
                      {entry.is_customer_visible ? (
                        <StatusBadge tone="info">{t(m.timeline.customerVisible)}</StatusBadge>
                      ) : null}
                    </>
                  }
                >
                  {entry.message ? (
                    <p className="mt-0.5 break-words whitespace-pre-wrap">{entry.message}</p>
                  ) : null}
                  <p className="text-muted-fg text-xs">
                    {isAutomatic(entry) ? t(m.timeline.automatically) : actorOf(entry.actor.type)}
                    {entry.edited_at ? ` · ${t(m.timeline.edited)}` : null}
                  </p>
                  {canNote && entry.type === 'note_added' ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="mt-1 -ml-2.5"
                      onClick={() => {
                        void run(() =>
                          callOperation(client, orderDeleteNote, { event_id: entry.id }),
                        );
                      }}
                    >
                      {t(m.timeline.deleteNote)}
                    </Button>
                  ) : null}
                </TimelineEntry>
              </Fragment>
            );
          })}
        </Timeline>
      )}
    </SectionCard>
  );
}
