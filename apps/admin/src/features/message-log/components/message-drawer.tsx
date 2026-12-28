import { ApiRequestError, callOperation, type ApiClientOptions } from '@commerce/api-client';
import { DROP_REASON_TEXTS, messageResend, type MessageDetail } from '@commerce/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, FileText, Link as LinkIcon, Mail, Truck } from 'lucide-react';
import {
  KeyValue,
  KeyValueList,
  SectionCard,
  SheetSkeleton,
  Timeline,
  TimelineEntry,
} from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import { Button, ErrorPanel, Sheet, StatusBadge } from '../../../shared/ui';
import { messageQuery } from '../api/queries';
import { STATUS_TONE } from '../lib/status';
import { messageLogMessages as m } from '../lib/messages';

type Props = {
  client: ApiClientOptions;
  environmentId: string;
  id: string | undefined;
  /** `messages:configure`: resend of a failed or bounced transactional message. */
  canResend: boolean;
  /** *Show technical details*: references, codes and link addresses. */
  technical: boolean;
  onClose: () => void;
};

const RESENDABLE = new Set<MessageDetail['status']>(['failed', 'bounced']);

/** F19 §12.18 detail drawer: events timeline, rendered preview, delivery details, resend. */
export function MessageDrawer({ client, environmentId, id, canResend, technical, onClose }: Props) {
  const t = useT();
  const format = useFormat();
  const queryClient = useQueryClient();
  const detail = useQuery({
    ...messageQuery(client, environmentId, id ?? ''),
    enabled: id !== undefined,
  });
  const resend = useMutation({
    mutationFn: (messageId: string) =>
      callOperation({ ...client, environmentId }, messageResend, { id: messageId }),
    onSuccess: () => queryClient.invalidateQueries(),
  });
  const message = detail.data;
  const resendProblem =
    resend.error instanceof ApiRequestError ? resend.error.body?.errors[0]?.message : undefined;

  return (
    <Sheet
      open={id !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t(m.drawer.title)}
      size="lg"
      footer={
        message &&
        canResend &&
        message.message_class === 'transactional' &&
        RESENDABLE.has(message.status) ? (
          <Button
            variant="primary"
            disabled={resend.isPending}
            onClick={() => {
              resend.mutate(message.id);
            }}
          >
            {t(m.drawer.resend)}
          </Button>
        ) : undefined
      }
    >
      {detail.isError ? <ErrorPanel error={detail.error} /> : null}
      {id !== undefined && detail.isPending ? <SheetSkeleton rows={8} /> : null}
      {message === undefined ? null : (
        <div className="flex flex-col gap-4 text-sm">
          <SectionCard
            hue="neutral"
            icon={Mail}
            title={message.subject ?? message.to_address ?? t(m.hidden)}
            aside={
              <StatusBadge tone={STATUS_TONE[message.status]}>
                {t(m.status[message.status])}
              </StatusBadge>
            }
          >
            <div className="flex flex-col gap-1 px-4 py-3">
              <p className="text-muted-fg flex flex-wrap items-center gap-2">
                {message.drop_reason ? (
                  <span>{t(DROP_REASON_TEXTS[message.drop_reason])}</span>
                ) : null}
                <span>{t(m.channel[message.channel])}</span>
                <span>{message.to_address ?? ''}</span>
              </p>
              {resend.data ? (
                <p role="status" className="text-ok-fg">
                  {t(m.drawer.resent, { status: t(m.status[resend.data.status]) })}
                </p>
              ) : null}
              {resend.isError ? (
                <p role="alert" className="text-bad-fg">
                  {resendProblem ?? t(m.drawer.resendFailed)}
                </p>
              ) : null}
            </div>
          </SectionCard>

          <SectionCard hue="neutral" icon={Clock} title={t(m.drawer.timeline)}>
            {message.events.length === 0 ? (
              <p className="text-muted-fg px-4 py-3">{t(m.drawer.noEvents)}</p>
            ) : (
              <Timeline label={t(m.drawer.timeline)}>
                {message.events.map((event, index) => (
                  <TimelineEntry
                    key={`${event.event_type}-${event.occurred_at}-${String(index)}`}
                    icon={Clock}
                    hue={
                      event.event_type === 'bounced' || event.event_type === 'complained'
                        ? 'bad'
                        : 'neutral'
                    }
                    title={
                      <>
                        {t(m.event[event.event_type])}
                        {event.is_machine_open ? (
                          <StatusBadge tone="neutral">{t(m.drawer.machineOpen)}</StatusBadge>
                        ) : null}
                        {event.is_bot_click ? (
                          <StatusBadge tone="neutral">{t(m.drawer.botClick)}</StatusBadge>
                        ) : null}
                      </>
                    }
                    time={format.dateTime(event.occurred_at)}
                    dateTime={event.occurred_at}
                    last={index === message.events.length - 1}
                  >
                    {technical && event.bounce_type ? (
                      <span className="text-muted-fg text-xs">
                        {t(m.drawer.bounceType, {
                          type: event.bounce_type,
                          code: event.bounce_code ?? '',
                        })}
                      </span>
                    ) : null}
                    {technical && event.url ? (
                      <code className="text-muted-fg text-xs break-all">{event.url}</code>
                    ) : null}
                  </TimelineEntry>
                ))}
              </Timeline>
            )}
          </SectionCard>

          <SectionCard hue="delivery" icon={Truck} title={t(m.drawer.delivery)}>
            <KeyValueList>
              <KeyValue label={t(m.columns.source)}>
                {t(m.source[message.source_type])}
                {technical && message.notification_key ? (
                  <code className="ml-2 text-xs">{message.notification_key}</code>
                ) : null}
              </KeyValue>
              {technical && message.template_id ? (
                <KeyValue label={t(m.drawer.template)} mono>
                  {message.template_id}
                </KeyValue>
              ) : null}
              {message.locale ? (
                <KeyValue label={t(m.drawer.locale)} mono>
                  {message.locale}
                </KeyValue>
              ) : null}
              {technical && message.provider_message_id ? (
                <KeyValue label={t(m.drawer.provider)} mono>
                  {message.provider_message_id}
                </KeyValue>
              ) : null}
              {technical ? (
                <KeyValue label={t(m.drawer.attempts)} mono>
                  {format.number(message.attempts)}
                </KeyValue>
              ) : null}
              {message.sms_segments !== null ? (
                <KeyValue label={t(m.drawer.smsSegments)} mono>
                  {format.number(message.sms_segments)}
                </KeyValue>
              ) : null}
              {technical && (message.error_code || message.error_message) ? (
                <KeyValue label={t(m.drawer.error)} className="text-bad-fg">
                  {[message.error_code, message.error_message].filter(Boolean).join(': ')}
                </KeyValue>
              ) : null}
            </KeyValueList>
          </SectionCard>

          {technical && message.tracked_links.length > 0 ? (
            <SectionCard hue="neutral" icon={LinkIcon} title={t(m.drawer.links)}>
              <ul className="flex flex-col gap-0.5 px-4 py-3">
                {message.tracked_links.map((link) => (
                  <li key={link.i} className="text-xs break-all">
                    <span className="num text-muted-fg mr-2">{link.i}</span>
                    <code>{link.url}</code>
                  </li>
                ))}
              </ul>
            </SectionCard>
          ) : null}

          <SectionCard hue="invoice" icon={FileText} title={t(m.drawer.preview)}>
            <div className="px-4 py-3">
              {message.body === null ? (
                <p className="text-muted-fg">{t(m.drawer.noBody)}</p>
              ) : message.body.html !== null ? (
                <iframe
                  title={t(m.drawer.previewFrame)}
                  sandbox=""
                  srcDoc={message.body.html}
                  className="border-border h-96 w-full rounded border bg-white"
                />
              ) : (
                <pre className="bg-subtle num overflow-auto rounded p-3 text-xs whitespace-pre-wrap">
                  {message.body.content
                    ? JSON.stringify(message.body.content, null, 2)
                    : (message.body.text ?? '')}
                </pre>
              )}
            </div>
          </SectionCard>
        </div>
      )}
    </Sheet>
  );
}
