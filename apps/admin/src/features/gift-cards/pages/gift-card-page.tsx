import { callOperation } from '@commerce/api-client';
import {
  giftCardActivate,
  giftCardAddNote,
  giftCardAdjustBalance,
  giftCardDeactivate,
  giftCardDelete,
  giftCardResend,
  giftCardResetPin,
  giftCardRevealCode,
  type GiftCard,
  type GiftCardEvent,
} from '@commerce/contracts';
import { useInfiniteQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import {
  Clock,
  Gift,
  Info,
  Minus,
  MoreHorizontal,
  Plus,
  StickyNote,
  UserRound,
  Wallet,
} from 'lucide-react';
import { Fragment, useCallback, useState } from 'react';
import { can, dashboardContextQuery } from '../../dashboard';
import {
  Chip,
  DetailPageBody,
  KeyValue,
  KeyValueList,
  SectionCard,
  Timeline,
  TimelineDay,
  TimelineEntry,
  TimelineRowsShape,
} from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import {
  Button,
  ConfirmDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  PageHeader,
  StatusBadge,
  SurfaceCanvas,
  Textarea,
  type StatusTone,
} from '../../../shared/ui';
import { giftCardEventsQuery, giftCardQuery } from '../api/queries';
import {
  AdjustBalanceDialog,
  ReasonDialog,
  ResendDialog,
  RevealedCode,
  problemOf,
} from '../components/gift-card-dialogs';
import { giftCardMessages as m } from '../lib/messages';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug/gift-cards/$giftCardId');
const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

const TONES: Record<GiftCard['status'], StatusTone> = {
  pending: 'info',
  active: 'ok',
  deactivated: 'warn',
  expired: 'neutral',
};
const DASH = '—';

type Dialogs = 'adjust' | 'deactivate' | 'reveal' | 'resend' | 'delete' | null;

/** A gift card: balance, actions, details, recipient, ledger and notes (F13 §12.9). */
export function GiftCardPage() {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { giftCardId, ...params } = route.useParams();
  const { environmentId } = storeRoute.useRouteContext();
  const { api } = router.options.context;
  const client = { ...api, environmentId };
  const { data: card } = useSuspenseQuery(giftCardQuery(api, environmentId, giftCardId));
  const { data: dashboard } = useSuspenseQuery(dashboardContextQuery(api, environmentId));
  const permissions = dashboard.permissions;
  const canWrite = can(permissions, 'gift_cards:write');
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [now] = useState(() => Date.now());
  // RevealedCode restarts its timer when onExpire changes: a stable identity keeps the 60 s window.
  const hideCode = useCallback(() => {
    setCode(null);
  }, [setCode]);

  const run = async (action: () => Promise<unknown>) => {
    setProblem(null);
    setNotice(null);
    try {
      await action();
      setDialog(null);
      await queryClient.invalidateQueries();
    } catch (error) {
      setProblem(problemOf(error, t(m.detail.actionFailed)));
    }
  };

  const channelName = (id: string) =>
    dashboard.channels.find((channel) => channel.id === id)?.name ?? id;
  const usable = card.status === 'pending' || card.status === 'deactivated';
  type Command = {
    key: string;
    label: string;
    show: boolean;
    destructive?: boolean;
    onClick: () => void;
  };
  const actions: Command[] = [
    {
      key: 'reveal',
      label: t(m.detail.reveal),
      show: can(permissions, 'gift_cards:reveal_code') && code === null,
      onClick: () => {
        setDialog('reveal');
      },
    },
    {
      key: 'resend',
      label: t(m.resend.open),
      show: canWrite && card.status === 'active',
      onClick: () => {
        setDialog('resend');
      },
    },
    {
      key: 'adjust',
      label: t(m.detail.adjust),
      show: can(permissions, 'gift_cards:adjust_balance'),
      onClick: () => {
        setDialog('adjust');
      },
    },
    {
      key: 'activate',
      label: t(m.detail.activate),
      show: canWrite && usable,
      onClick: () => {
        void run(() => callOperation(client, giftCardActivate, { id: card.id }));
      },
    },
    {
      key: 'deactivate',
      destructive: true,
      label: t(m.detail.deactivate),
      show: canWrite && card.status === 'active',
      onClick: () => {
        setDialog('deactivate');
      },
    },
    {
      key: 'pin',
      label: t(m.detail.resetPin),
      show: canWrite && card.has_pin,
      onClick: () => {
        void run(async () => {
          const reset = await callOperation(client, giftCardResetPin, { id: card.id });
          setNotice(t(m.detail.newPin, { pin: reset.pin }));
        });
      },
    },
    {
      key: 'delete',
      destructive: true,
      label: t(m.detail.delete),
      show: can(permissions, 'gift_cards:delete'),
      onClick: () => {
        setDialog('delete');
      },
    },
  ];

  // One primary action for the status, one secondary beside it, the rest under "More".
  const offered = actions.filter((action) => action.show);
  const find = (key: string) => offered.find((action) => action.key === key);
  const primary = find('activate') ?? find('adjust') ?? find('resend');
  const secondary = [find('adjust'), find('resend')].find(
    (action) => action !== undefined && action !== primary,
  );
  const more = offered.filter((action) => action !== primary && action !== secondary);
  const button = (action: Command, variant: 'primary' | 'secondary') => (
    <Button variant={variant} onClick={action.onClick}>
      {action.label}
    </Button>
  );
  const listHref = `/${params.orgSlug}/${params.storeSlug}/${params.envSlug}/gift-cards`;
  const locked = card.locked_until !== null && new Date(card.locked_until).getTime() > now;

  return (
    <SurfaceCanvas>
      <PageHeader
        title={card.masked_code}
        back={{
          label: t(m.title),
          href: listHref,
          onBack: () => {
            void router.navigate({ href: listHref });
          },
        }}
        actions={
          <>
            {more.length > 0 ? (
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button size="icon" aria-label={t(m.detail.more)}>
                    <MoreHorizontal aria-hidden="true" className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {more.map((action) => (
                    <DropdownMenuItem
                      key={action.key}
                      destructive={action.destructive ?? false}
                      onSelect={action.onClick}
                    >
                      {action.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            {secondary ? button(secondary, 'secondary') : null}
            {primary ? button(primary, 'primary') : null}
          </>
        }
      >
        <span className="text-muted-fg num">
          {format.money(card.current_balance, card.currency)}
        </span>
        <StatusBadge tone={TONES[card.status]}>{t(m.statuses[card.status])}</StatusBadge>
        {card.is_promotional ? <Chip hue="payment">{t(m.promotional)}</Chip> : null}
      </PageHeader>
      <DetailPageBody
        top={
          problem || notice || locked ? (
            <div className="flex flex-col gap-2">
              {problem ? (
                <p role="alert" className="text-bad-fg text-sm">
                  {problem}
                </p>
              ) : null}
              {notice ? (
                <p role="status" className="num text-sm">
                  {notice}
                </p>
              ) : null}
              {locked && card.locked_until !== null ? (
                <p className="bg-warn-bg text-warn-fg rounded-lg p-3 text-sm">
                  {t(m.detail.locked, { until: format.dateTime(card.locked_until) })}
                </p>
              ) : null}
            </div>
          ) : null
        }
        main={
          <>
            <SectionCard hue="payment" icon={Wallet} title={t(m.detail.balance)}>
              <div className="flex flex-wrap items-end gap-6 px-4 pt-3">
                <p className="num text-2xl font-semibold">
                  {format.money(card.current_balance, card.currency)}
                </p>
                {code === null ? null : (
                  <div className="flex flex-col">
                    <span className="text-muted-fg text-xs">{t(m.detail.revealed)}</span>
                    <RevealedCode code={code} onExpire={hideCode} />
                  </div>
                )}
              </div>
              <KeyValueList>
                <KeyValue label={t(m.fields.initial)} mono>
                  {format.money(card.initial_balance, card.currency)}
                </KeyValue>
                <KeyValue label={t(m.fields.currency)}>{card.currency}</KeyValue>
                <KeyValue label={t(m.fields.expires)}>
                  {card.expires_at === null ? t(m.fields.noExpiry) : format.date(card.expires_at)}
                </KeyValue>
              </KeyValueList>
            </SectionCard>
            <Ledger card={card} client={client} />
            {canWrite ? (
              <SectionCard hue="neutral" icon={StickyNote} title={t(m.sections.notes)}>
                <div className="flex flex-col items-start gap-2.5 px-4 py-3">
                  <Textarea
                    aria-label={t(m.fields.note)}
                    maxLength={2000}
                    value={note}
                    onChange={(event) => {
                      setNote(event.target.value);
                    }}
                  />
                  <Button
                    disabled={note.trim() === ''}
                    onClick={() => {
                      void run(async () => {
                        await callOperation(client, giftCardAddNote, {
                          id: card.id,
                          note: note.trim(),
                        });
                        setNote('');
                      });
                    }}
                  >
                    {t(m.notes.add)}
                  </Button>
                </div>
              </SectionCard>
            ) : null}
          </>
        }
        rail={
          <>
            <SectionCard hue="neutral" icon={Info} title={t(m.sections.details)}>
              <KeyValueList>
                <KeyValue label={t(m.fields.source)}>
                  {t(m.sources[card.source])}
                  {card.is_promotional ? ` · ${t(m.promotional)}` : ''}
                </KeyValue>
                <KeyValue label={t(m.fields.channels)}>
                  {card.usable_channel_ids.length === 0
                    ? t(m.fields.allChannels)
                    : format.list(card.usable_channel_ids.map(channelName))}
                </KeyValue>
                <KeyValue label={t(m.fields.pin)}>
                  {card.has_pin ? t(m.fields.pinYes) : t(m.fields.pinNo)}
                </KeyValue>
                <KeyValue label={t(m.fields.email)}>{card.issued_to_email ?? DASH}</KeyValue>
                <KeyValue label={t(m.fields.tags)}>
                  {card.tags.length === 0 ? DASH : format.list(card.tags)}
                </KeyValue>
              </KeyValueList>
            </SectionCard>
            <SectionCard hue="customer" icon={UserRound} title={t(m.sections.recipient)}>
              <KeyValueList>
                <KeyValue label={t(m.fields.recipientName)}>{card.recipient_name ?? DASH}</KeyValue>
                <KeyValue label={t(m.fields.recipientEmail)}>
                  {card.recipient_email ?? DASH}
                </KeyValue>
                <KeyValue label={t(m.fields.sender)}>{card.sender_name ?? DASH}</KeyValue>
                <KeyValue label={t(m.fields.message)}>{card.personal_message ?? DASH}</KeyValue>
                <KeyValue label={t(m.fields.sendAt)}>
                  {card.send_at === null ? DASH : format.dateTime(card.send_at)}
                </KeyValue>
                <KeyValue label={t(m.fields.delivery)}>
                  {t(m.delivery[card.delivery_status])}
                </KeyValue>
              </KeyValueList>
            </SectionCard>
          </>
        }
      />
      <AdjustBalanceDialog
        key={`adjust-${String(card.version)}`}
        card={card}
        open={dialog === 'adjust'}
        onClose={() => {
          setDialog(null);
        }}
        onSave={(input) =>
          run(() =>
            callOperation(client, giftCardAdjustBalance, {
              id: card.id,
              expected_version: card.version,
              ...input,
            }),
          )
        }
      />
      <ResendDialog
        key={`resend-${String(card.version)}`}
        card={card}
        open={dialog === 'resend'}
        onClose={() => {
          setDialog(null);
        }}
        onSend={(email) =>
          run(async () => {
            const sent = await callOperation(client, giftCardResend, {
              id: card.id,
              ...(email === null ? {} : { email }),
            });
            const to = sent.gift_card.recipient_email ?? sent.gift_card.issued_to_email ?? '';
            const notice = {
              queued: m.resend.queued,
              not_configured: m.resend.waiting,
              retry: m.resend.retrying,
              failed: m.resend.failed,
            }[sent.outcome];
            setNotice(t(notice, { email: to }));
          })
        }
      />
      <ReasonDialog
        open={dialog === 'deactivate'}
        title={t(m.detail.deactivateTitle)}
        confirmLabel={t(m.detail.deactivate)}
        destructive
        onClose={() => {
          setDialog(null);
        }}
        onConfirm={(reason) =>
          run(() => callOperation(client, giftCardDeactivate, { id: card.id, reason }))
        }
      />
      <ReasonDialog
        open={dialog === 'reveal'}
        title={t(m.detail.revealTitle)}
        body={t(m.detail.revealBody)}
        confirmLabel={t(m.detail.reveal)}
        onClose={() => {
          setDialog(null);
        }}
        onConfirm={(reason) =>
          run(async () => {
            const revealed = await callOperation(client, giftCardRevealCode, {
              id: card.id,
              reason,
            });
            setCode(revealed.code);
          })
        }
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        title={t(m.detail.deleteTitle)}
        body={t(m.detail.deleteBody)}
        confirmLabel={t(m.detail.delete)}
        destructive
        onConfirm={() => {
          void run(async () => {
            await callOperation(client, giftCardDelete, { id: card.id });
            await router.navigate({
              to: '/$orgSlug/$storeSlug/$envSlug/gift-cards',
              params,
              search: {},
            });
          });
        }}
      />
    </SurfaceCanvas>
  );
}

/** Every ledger entry: event, signed change, balance after, reason or note, under its day. */
function Ledger({
  card,
  client,
}: {
  card: GiftCard;
  client: Parameters<typeof giftCardEventsQuery>[0];
}) {
  const t = useT();
  const format = useFormat();
  const query = useInfiniteQuery(giftCardEventsQuery(client, card.id));
  const entries: GiftCardEvent[] = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <SectionCard
      hue="neutral"
      icon={Clock}
      title={t(m.sections.ledger)}
      loading={query.isPending}
      skeleton={<TimelineRowsShape rows={3} />}
    >
      <Timeline label={t(m.sections.ledger)}>
        {entries.map((entry, index) => {
          const delta = entry.balance_delta === null ? null : Number(entry.balance_delta);
          const day = format.date(entry.occurred_at, 'full');
          const previous = entries[index - 1];
          const next = entries[index + 1];
          const detail = entry.note ?? entry.reason;
          const change =
            delta === null ? null : `${delta > 0 ? '+' : ''}${format.money(delta, entry.currency)}`;
          return (
            <Fragment key={entry.id}>
              {previous && format.date(previous.occurred_at, 'full') === day ? null : (
                <TimelineDay>{day}</TimelineDay>
              )}
              <TimelineEntry
                icon={delta === null ? Gift : delta < 0 ? Minus : Plus}
                hue="payment"
                time={format.time(entry.occurred_at, 'short')}
                dateTime={entry.occurred_at}
                last={!next || format.date(next.occurred_at, 'full') !== day}
                title={
                  <>
                    <span>{t(m.events[entry.type])}</span>
                    {change === null ? null : (
                      <span
                        className={`num ${delta !== null && delta < 0 ? 'text-bad-fg' : 'text-ok-fg'}`}
                      >
                        {change}
                      </span>
                    )}
                  </>
                }
              >
                {detail ? <p className="mt-0.5 break-words whitespace-pre-wrap">{detail}</p> : null}
                {entry.balance_after === null ? null : (
                  <p className="text-muted-fg num text-xs">
                    {t(m.ledger.balanceAfter, {
                      amount: format.money(entry.balance_after, entry.currency),
                    })}
                  </p>
                )}
              </TimelineEntry>
            </Fragment>
          );
        })}
      </Timeline>
      {query.hasNextPage ? (
        <div className="px-4 pb-3">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              void query.fetchNextPage();
            }}
          >
            {t(m.ledger.more)}
          </Button>
        </div>
      ) : null}
    </SectionCard>
  );
}
