import { ApiRequestError, callOperation, type ApiClientOptions } from '@commerce/api-client';
import { customerNoteCreate, customerNoteDelete, customerNoteUpdate } from '@commerce/contracts';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { Clock, MapPin, ShieldCheck, StickyNote, UserRound } from 'lucide-react';
import { Suspense, useState } from 'react';
import { SectionCard, Timeline, TimelineEntry, TimelineRowsShape } from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import { Button, StatusBadge, Textarea } from '../../../shared/ui';
import { customerNotesQuery, customerTimelineQuery } from '../api/queries';
import { customersMessages as m } from '../lib/messages';

type Props = {
  client: ApiClientOptions & { environmentId: string };
  customerId: string;
  canWrite: boolean;
};

const EVENT_LABELS: Record<string, (typeof m.events)[keyof typeof m.events]> = m.events;

const eventIcon = (type: string) => {
  if (type.startsWith('address') || type === 'default_address_changed') return MapPin;
  if (type.startsWith('note') || type.startsWith('tag')) return StickyNote;
  if (type.startsWith('gdpr')) return ShieldCheck;
  if (type.startsWith('account') || type.startsWith('guest')) return UserRound;
  return Clock;
};

/** Notes and history of a customer; each card waits for its own query. */
export function ActivityPanel(props: Props) {
  const t = useT();
  return (
    <>
      <Suspense
        fallback={
          <SectionCard hue="neutral" icon={StickyNote} title={t(m.activity.notesTitle)} loading />
        }
      >
        <NotesCard {...props} />
      </Suspense>
      <Suspense
        fallback={
          <SectionCard
            hue="neutral"
            icon={Clock}
            title={t(m.activity.timelineTitle)}
            loading
            skeleton={<TimelineRowsShape rows={3} />}
          />
        }
      >
        <TimelineCard {...props} />
      </Suspense>
    </>
  );
}

function NotesCard({ client, customerId, canWrite }: Props) {
  const t = useT();
  const format = useFormat();
  const queryClient = useQueryClient();
  const { data: notes } = useSuspenseQuery(
    customerNotesQuery(client, client.environmentId, customerId),
  );
  const [body, setBody] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const refresh = () => queryClient.invalidateQueries();

  const add = async () => {
    setProblem(null);
    try {
      await callOperation(client, customerNoteCreate, {
        customer_id: customerId,
        body: body.trim(),
      });
      setBody('');
      await refresh();
    } catch (error) {
      const first = error instanceof ApiRequestError ? error.body?.errors[0] : undefined;
      setProblem(first?.message ?? t(m.activity.noteFailed));
    }
  };

  return (
    <SectionCard hue="neutral" icon={StickyNote} title={t(m.activity.notesTitle)}>
      <div className="flex flex-col gap-3 px-4 py-3">
        {canWrite ? (
          <div className="flex flex-col gap-2">
            <Textarea
              aria-label={t(m.activity.notePlaceholder)}
              placeholder={t(m.activity.notePlaceholder)}
              rows={3}
              value={body}
              onChange={(event) => {
                setBody(event.target.value);
              }}
            />
            {problem ? (
              <p role="alert" className="text-bad-fg text-sm">
                {problem}
              </p>
            ) : null}
            <div>
              <Button
                variant="primary"
                disabled={body.trim() === ''}
                onClick={() => {
                  void add();
                }}
              >
                {t(m.activity.addNote)}
              </Button>
            </div>
          </div>
        ) : null}
        {notes.items.length === 0 ? (
          <p className="text-muted-fg text-sm">{t(m.activity.noNotes)}</p>
        ) : null}
        <ul className="flex flex-col gap-2">
          {notes.items.map((note) => (
            <li key={note.id} className="border-border rounded-lg border p-3 text-sm">
              <div className="mb-1 flex items-center gap-2">
                {note.is_pinned ? (
                  <StatusBadge tone="info">{t(m.activity.pinned)}</StatusBadge>
                ) : null}
                <span className="text-muted-fg text-xs">{format.dateTime(note.created_at)}</span>
              </div>
              <p className="whitespace-pre-wrap">{note.body}</p>
              {canWrite ? (
                <div className="mt-2 flex gap-2">
                  <Button
                    size="sm"
                    onClick={() => {
                      void callOperation(client, customerNoteUpdate, {
                        id: note.id,
                        is_pinned: !note.is_pinned,
                      }).then(refresh);
                    }}
                  >
                    {t(note.is_pinned ? m.activity.unpin : m.activity.pin)}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      void callOperation(client, customerNoteDelete, { id: note.id }).then(refresh);
                    }}
                  >
                    {t(m.activity.deleteNote)}
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </SectionCard>
  );
}

function TimelineCard({ client, customerId }: Props) {
  const t = useT();
  const format = useFormat();
  const { data: timeline } = useSuspenseQuery(
    customerTimelineQuery(client, client.environmentId, customerId),
  );
  return (
    <SectionCard hue="neutral" icon={Clock} title={t(m.activity.timelineTitle)}>
      {timeline.items.length === 0 ? (
        <p className="text-muted-fg px-4 py-3">{t(m.activity.noEvents)}</p>
      ) : (
        <Timeline label={t(m.activity.timelineTitle)}>
          {timeline.items.map((entry, index) => (
            <TimelineEntry
              key={entry.id}
              icon={eventIcon(entry.type)}
              hue="neutral"
              title={t(EVENT_LABELS[entry.type] ?? m.events.other)}
              time={format.dateTime(entry.occurred_at)}
              dateTime={entry.occurred_at}
              last={index === timeline.items.length - 1}
            />
          ))}
        </Timeline>
      )}
    </SectionCard>
  );
}
