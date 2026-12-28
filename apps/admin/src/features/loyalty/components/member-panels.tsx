import { callOperation } from '@commerce/api-client';
import {
  LOYALTY_ADJUST_REASON_VALUES,
  LOYALTY_LEDGER_ENTRY_TYPE_VALUES,
  loyaltyRedemptionCancel,
  loyaltyRedemptionMarkFulfilled,
  type LoyaltyLedgerEntry,
  type LoyaltyLot,
  type LoyaltyMember,
  type LoyaltyProgram,
  type LoyaltyRedemption,
  type LoyaltyTier,
} from '@commerce/contracts';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { getRouteApi, Link, useRouter } from '@tanstack/react-router';
import { Award, Coins, Gift, History, Layers, Users } from 'lucide-react';
import { Fragment, useState } from 'react';
import { useFormat, useT } from '../../../shared/i18n';
import {
  Chip,
  KeyValue,
  KeyValueList,
  KeyValueSkeleton,
  SectionCard,
  Timeline,
  TimelineEntry,
  TimelineRowsShape,
} from '../../../shared/detail';
import {
  Button,
  Dialog,
  Input,
  Select,
  Skeleton,
  SkeletonRegion,
  StatusBadge,
  Switch,
  useToast,
  type StatusTone,
} from '../../../shared/ui';
import {
  loyaltyLedgerQuery,
  loyaltyLotsQuery,
  loyaltyMemberRedemptionsQuery,
  loyaltyTierHistoryQuery,
  memberReferralsQuery,
  referralProgramQuery,
  type LedgerEntryType,
} from '../api/queries';
import { loyaltyMessages } from '../lib/messages';
import { problemOf } from '../lib/problem';
import { TierChip } from './members-tab';
import { ReferralStatus } from './referral-dialogs';

// F20 §12.4 member detail panels: balance, tier progress and history, ledger, lots,
// redemptions and referrals.

const m = loyaltyMessages;
const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');
type Reason = (typeof LOYALTY_ADJUST_REASON_VALUES)[number];

/** Balance card with the pending schedule from the member's pending lots. */
export function BalancePanel({
  member,
  program,
  lots,
  lotsPending,
}: {
  member: LoyaltyMember;
  program: LoyaltyProgram;
  lots: readonly LoyaltyLot[];
  lotsPending: boolean;
}) {
  const t = useT();
  const format = useFormat();
  const worth = member.balance_available * Number(program.liability_point_value_amount);
  const pending = lots.filter((lot) => lot.status === 'pending');
  return (
    <div data-testid="loyalty-member-balance">
      <SectionCard hue="payment" icon={Coins} title={t(m.member.balance)}>
        <KeyValueList>
          <KeyValue label={t(m.member.available)} mono>
            {format.number(member.balance_available)}
          </KeyValue>
          <KeyValue label={t(m.member.pending)} mono>
            {format.number(member.balance_pending)}
          </KeyValue>
          <KeyValue label={t(m.member.held)} mono>
            {format.number(member.balance_held)}
          </KeyValue>
          <KeyValue label={t(m.member.debt)} mono>
            <span className={member.points_debt > 0 ? 'text-bad-fg' : undefined}>
              {format.number(member.points_debt)}
            </span>
          </KeyValue>
        </KeyValueList>
        <div className="border-border flex flex-col gap-2 border-t px-4 py-3">
          <p className="text-muted-fg text-xs">
            {t(m.member.worth, {
              amount: format.money(worth.toFixed(2), program.liability_currency),
            })}
          </p>
          {lotsPending && member.balance_pending > 0 ? (
            <SkeletonRegion>
              <Skeleton className="h-3 w-40" />
            </SkeletonRegion>
          ) : null}
          {pending.length === 0 ? null : (
            <div className="flex flex-col gap-1">
              <h3 className="text-xs font-semibold">{t(m.member.pendingSchedule)}</h3>
              <ul className="text-sm">
                {pending.map((lot) => (
                  <li key={lot.id} className="num">
                    {lot.available_at === null
                      ? t(m.member.pendingUndated, {
                          points: format.number(lot.points_remaining),
                        })
                      : t(m.member.pendingOn, {
                          points: format.number(lot.points_remaining),
                          date: format.date(lot.available_at),
                        })}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </SectionCard>
    </div>
  );
}

/** Tier, validity, progress to the next tier and the tier timeline (§12.4, §5.4). */
export function TierPanel({
  environmentId,
  member,
  program,
  tiers,
  tiersPending,
}: {
  environmentId: string;
  member: LoyaltyMember;
  program: LoyaltyProgram;
  tiers: readonly LoyaltyTier[];
  tiersPending: boolean;
}) {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const { api } = router.options.context;
  const history = useQuery(loyaltyTierHistoryQuery(api, environmentId, member.id));
  const ladder = [...tiers].sort((a, b) => a.rank - b.rank);
  const current = ladder.find((tier) => tier.id === member.tier_id);
  const next = ladder.find(
    (tier) =>
      !tier.is_invite_only && tier.rank > (current?.rank ?? -1) && tier.threshold_value !== '0',
  );
  const qualifying = Number(member.tier_qualifying_value);
  const threshold = next === undefined ? 0 : Number(next.threshold_value);
  const percent = threshold > 0 ? Math.min(100, (qualifying / threshold) * 100) : 100;
  const value = (amount: number | string) =>
    program.tier_metric === 'spend'
      ? format.money(String(amount), program.tier_spend_currency ?? program.liability_currency)
      : format.number(amount);
  return (
    <div data-testid="loyalty-member-tier">
      <SectionCard hue="customer" icon={Award} title={t(m.member.tier)} loading={tiersPending}>
        <div className="flex flex-col gap-3 px-4 py-3">
          {current === undefined ? (
            <p className="text-muted-fg text-sm">{t(m.member.noTier)}</p>
          ) : (
            <div className="flex flex-col gap-1 text-sm">
              <TierChip tier={current} />
              <p className="text-muted-fg flex flex-wrap gap-x-3 text-xs">
                {member.tier_valid_until === null ? null : (
                  <span>
                    {t(m.member.validUntil, { date: format.date(member.tier_valid_until) })}
                  </span>
                )}
                {member.tier_grace_until === null ? null : (
                  <span>
                    {t(m.member.graceUntil, { date: format.date(member.tier_grace_until) })}
                  </span>
                )}
                {member.tier_locked_until === null ? null : (
                  <span>
                    {t(m.member.lockedUntil, { date: format.date(member.tier_locked_until) })}
                  </span>
                )}
              </p>
            </div>
          )}
          {ladder.length === 0 || (current === undefined && next === undefined) ? null : next ===
            undefined ? (
            <p className="text-sm">{t(m.member.topTier)}</p>
          ) : (
            <div className="flex flex-col gap-1">
              <p className="text-sm">
                {t(m.member.toNext, {
                  value: value(qualifying),
                  threshold: value(threshold),
                  tier: next.name,
                })}
              </p>
              <div
                className="bg-subtle h-1.5 w-full rounded-full"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(percent)}
              >
                <div
                  className="bg-inverse-bg h-1.5 rounded-full"
                  style={{ width: `${String(percent)}%` }}
                />
              </div>
            </div>
          )}
          <h3 className="text-xs font-semibold">{t(m.member.tierHistory)}</h3>
        </div>
        {history.isPending ? (
          <SkeletonRegion>
            <TimelineRowsShape rows={2} />
          </SkeletonRegion>
        ) : (history.data ?? []).length === 0 ? (
          <p className="text-muted-fg px-4 pb-3 text-sm">{t(m.member.noTierHistory)}</p>
        ) : (
          <div data-testid="loyalty-tier-history">
            <Timeline label={t(m.member.tierHistory)}>
              {(history.data ?? []).map((entry, index, entries) => (
                <TimelineEntry
                  key={entry.id}
                  icon={History}
                  hue="customer"
                  title={
                    entry.from_tier === null
                      ? t(m.member.tierFirst, { to: entry.to_tier.name })
                      : t(m.member.tierChange, {
                          from: entry.from_tier.name,
                          to: entry.to_tier.name,
                        })
                  }
                  time={format.date(entry.occurred_at)}
                  dateTime={entry.occurred_at}
                  last={index === entries.length - 1}
                >
                  <p className="text-muted-fg">
                    {t(m.member.historyReason, {
                      direction: t(m.member.direction[entry.direction]),
                      reason: t(m.member.tierReason[entry.reason]),
                    })}
                  </p>
                  {entry.note === null ? null : <p className="text-muted-fg">{entry.note}</p>}
                </TimelineEntry>
              ))}
            </Timeline>
          </div>
        )}
      </SectionCard>
    </div>
  );
}

const ALL = 'all';

/** Ledger with a type filter; a row opens its calculation and the lots it took from. */
export function LedgerPanel({
  environmentId,
  member,
  lots,
}: {
  environmentId: string;
  member: LoyaltyMember;
  lots: readonly LoyaltyLot[];
}) {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const params = storeRoute.useParams();
  const { api } = router.options.context;
  const [type, setType] = useState<LedgerEntryType | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const ledger = useInfiniteQuery(loyaltyLedgerQuery(api, environmentId, member.id, type));
  const rows = ledger.data?.pages.flatMap((page) => page.items) ?? [];
  const expiryOf = (row: LoyaltyLedgerEntry) =>
    lots.find((lot) => lot.id === row.lot_id)?.expires_at ?? null;
  const reasonOf = (code: string | null) =>
    code !== null && (LOYALTY_ADJUST_REASON_VALUES as readonly string[]).includes(code)
      ? t(m.adjust.reasonLabel[code as Reason])
      : code;
  const actorOf = (actor: LoyaltyLedgerEntry['actor']) =>
    actor.type === 'system'
      ? t(m.member.actor.system)
      : actor.type === 'customer'
        ? t(m.member.actor.customer)
        : actor.type === 'user' || actor.type === 'staff'
          ? t(m.member.actor.staff)
          : t(m.member.actor.other, { type: actor.type });
  return (
    <div data-testid="loyalty-member-ledger">
      <SectionCard
        hue="payment"
        icon={History}
        title={t(m.member.ledger)}
        aside={
          <div className="w-44">
            <Select
              aria-label={t(m.ledger.column.type)}
              value={type ?? ALL}
              onValueChange={(value) => {
                setType(LOYALTY_LEDGER_ENTRY_TYPE_VALUES.find((entry) => entry === value) ?? null);
              }}
              options={[
                { value: ALL, label: t(m.member.allTypes) },
                ...LOYALTY_LEDGER_ENTRY_TYPE_VALUES.map((value) => ({
                  value,
                  label: t(m.ledger.type[value]),
                })),
              ]}
            />
          </div>
        }
      >
        {ledger.isPending ? (
          <KeyValueSkeleton rows={4} />
        ) : rows.length === 0 ? (
          <p className="text-muted-fg px-4 py-3 text-sm">{t(m.ledger.empty)}</p>
        ) : (
          <div className="overflow-x-auto px-4 py-2">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-fg text-left">
                  <th className="py-1 font-normal">{t(m.ledger.column.date)}</th>
                  <th className="py-1 font-normal">{t(m.ledger.column.type)}</th>
                  <th className="py-1 font-normal">{t(m.member.ledgerColumn.description)}</th>
                  <th className="py-1 text-right font-normal">{t(m.ledger.column.points)}</th>
                  <th className="py-1 font-normal">{t(m.member.ledgerColumn.status)}</th>
                  <th className="py-1 font-normal">{t(m.member.ledgerColumn.expires)}</th>
                  <th className="py-1 font-normal">{t(m.member.ledgerColumn.actor)}</th>
                  <th className="py-1 font-normal" />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const expires = expiryOf(row);
                  const expanded = open === row.id;
                  return (
                    <Fragment key={row.id}>
                      <tr className="border-border border-t">
                        <td className="py-1.5">{format.dateTime(row.occurred_at)}</td>
                        <td className="py-1.5">{t(m.ledger.type[row.entry_type])}</td>
                        <td className="py-1.5">
                          <span className="flex flex-wrap gap-x-2">
                            {reasonOf(row.reason_code) === null ? null : (
                              <span>{reasonOf(row.reason_code)}</span>
                            )}
                            {row.order_id === null ? null : (
                              <Link
                                to="/$orgSlug/$storeSlug/$envSlug/orders/$orderId"
                                params={{ ...params, orderId: row.order_id }}
                                className="hover:underline"
                              >
                                {t(m.member.order, { id: row.order_id })}
                              </Link>
                            )}
                            {row.note === null ? null : (
                              <span className="text-muted-fg">{row.note}</span>
                            )}
                          </span>
                        </td>
                        <td
                          className={`num py-1.5 text-right ${row.points < 0 ? 'text-bad-fg' : 'text-ok-fg'}`}
                        >
                          {format.number(row.points, { signDisplay: 'exceptZero' })}
                        </td>
                        <td className="py-1.5">
                          {row.credit_status === null
                            ? null
                            : t(m.member.creditStatus[row.credit_status])}
                        </td>
                        <td className="py-1.5">{expires === null ? null : format.date(expires)}</td>
                        <td className="py-1.5">{actorOf(row.actor)}</td>
                        <td className="py-1.5 text-right">
                          {row.breakdown === null && row.lot_allocations === null ? null : (
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-expanded={expanded}
                              onClick={() => {
                                setOpen(expanded ? null : row.id);
                              }}
                            >
                              {t(expanded ? m.member.collapse : m.member.expand)}
                            </Button>
                          )}
                        </td>
                      </tr>
                      {expanded ? (
                        <tr>
                          <td colSpan={8} className="bg-subtle rounded p-3">
                            <EntryDetails entry={row} />
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {ledger.hasNextPage ? (
          <div className="px-4 pb-3">
            <Button
              onClick={() => {
                void ledger.fetchNextPage();
              }}
            >
              {t(m.members.loadMore)}
            </Button>
          </div>
        ) : null}
      </SectionCard>
    </div>
  );
}

function EntryDetails({ entry }: { entry: LoyaltyLedgerEntry }) {
  const t = useT();
  const format = useFormat();
  const shown = (value: unknown) =>
    typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
      ? String(value)
      : JSON.stringify(value);
  return (
    <div className="flex flex-col gap-2 text-xs" data-testid="loyalty-entry-details">
      {entry.breakdown === null ? null : (
        <div>
          <h4 className="font-semibold">{t(m.member.breakdown)}</h4>
          <table className="num">
            <tbody>
              {Object.entries(entry.breakdown).map(([key, value]) => (
                <tr key={key}>
                  <td className="text-muted-fg pr-4 align-top">{key}</td>
                  <td className="break-all">{shown(value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {entry.lot_allocations === null || entry.lot_allocations.length === 0 ? null : (
        <div>
          <h4 className="font-semibold">{t(m.member.allocations)}</h4>
          <ul className="num">
            {entry.lot_allocations.map((allocation) => (
              <li key={allocation.lot_id}>
                {t(m.member.allocation, {
                  lot: allocation.lot_id,
                  points: format.number(allocation.points),
                })}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const LOT_TONE: Record<LoyaltyLot['status'], StatusTone> = {
  pending: 'info',
  available: 'ok',
  consumed: 'neutral',
  expired: 'neutral',
  reversed: 'warn',
};

/** The advanced lots table (§12.4 "Lots"), behind a toggle. */
export function LotsPanel({ lots, pending }: { lots: readonly LoyaltyLot[]; pending: boolean }) {
  const t = useT();
  const format = useFormat();
  const [shown, setShown] = useState(false);
  return (
    <SectionCard
      hue="payment"
      icon={Layers}
      title={t(m.member.lots)}
      aside={<Switch aria-label={t(m.member.lots)} checked={shown} onCheckedChange={setShown} />}
    >
      {!shown ? undefined : pending ? (
        <KeyValueSkeleton rows={3} />
      ) : lots.length === 0 ? (
        <p className="text-muted-fg px-4 py-3 text-sm">{t(m.member.noLots)}</p>
      ) : (
        <div className="overflow-x-auto px-4 py-2">
          <table className="w-full text-sm" data-testid="loyalty-member-lots">
            <thead>
              <tr className="text-muted-fg text-left">
                <th className="py-1 font-normal">{t(m.member.lotColumn.id)}</th>
                <th className="py-1 text-right font-normal">{t(m.member.lotColumn.original)}</th>
                <th className="py-1 text-right font-normal">{t(m.member.lotColumn.remaining)}</th>
                <th className="py-1 font-normal">{t(m.member.lotColumn.status)}</th>
                <th className="py-1 font-normal">{t(m.member.lotColumn.availableAt)}</th>
                <th className="py-1 font-normal">{t(m.member.lotColumn.expiresAt)}</th>
              </tr>
            </thead>
            <tbody>
              {lots.map((lot) => (
                <tr key={lot.id} className="border-border border-t">
                  <td className="num py-1.5 text-xs">{lot.id}</td>
                  <td className="num py-1.5 text-right">{format.number(lot.points_original)}</td>
                  <td className="num py-1.5 text-right">{format.number(lot.points_remaining)}</td>
                  <td className="py-1.5">
                    <StatusBadge tone={LOT_TONE[lot.status]}>
                      {t(m.member.lotStatus[lot.status])}
                    </StatusBadge>
                  </td>
                  <td className="py-1.5">
                    {lot.available_at === null ? null : format.date(lot.available_at)}
                  </td>
                  <td className="py-1.5">
                    {lot.expires_at === null ? null : format.date(lot.expires_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );
}

const REDEMPTION_TONE: Record<LoyaltyRedemption['status'], StatusTone> = {
  held: 'info',
  committed: 'ok',
  issued: 'ok',
  used: 'neutral',
  pending_fulfillment: 'warn',
  fulfilled: 'ok',
  released: 'neutral',
  expired: 'neutral',
  cancelled: 'neutral',
  reversed: 'warn',
  partially_reversed: 'warn',
};

/** The member's redemptions with Cancel (points back by choice) and Mark delivered. */
export function RedemptionsPanel({
  environmentId,
  member,
  canWrite,
  canAdjust,
}: {
  environmentId: string;
  member: LoyaltyMember;
  canWrite: boolean;
  canAdjust: boolean;
}) {
  const t = useT();
  const format = useFormat();
  const { show } = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { api } = router.options.context;
  const client = { ...api, environmentId };
  const redemptions = useQuery(loyaltyMemberRedemptionsQuery(api, environmentId, member.id));
  const [cancelling, setCancelling] = useState<LoyaltyRedemption | null>(null);
  const [fulfilling, setFulfilling] = useState<LoyaltyRedemption | null>(null);
  const run = async (action: () => Promise<unknown>) => {
    try {
      await action();
      show({ message: t(m.members.changed) });
      await queryClient.invalidateQueries();
    } catch (error) {
      show({ message: problemOf(error).message ?? t(m.failed) });
    }
  };
  const rows = redemptions.data ?? [];
  return (
    <div data-testid="loyalty-member-redemptions">
      <SectionCard hue="payment" icon={Gift} title={t(m.member.redemptions)}>
        {redemptions.isPending ? (
          <KeyValueSkeleton rows={3} />
        ) : rows.length === 0 ? (
          <p className="text-muted-fg px-4 py-3 text-sm">{t(m.member.noRedemptions)}</p>
        ) : (
          <div className="overflow-x-auto px-4 py-2">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-fg text-left">
                  <th className="py-1 font-normal">{t(m.redemptions.column.date)}</th>
                  <th className="py-1 font-normal">{t(m.redemptions.column.reward)}</th>
                  <th className="py-1 text-right font-normal">{t(m.redemptions.column.points)}</th>
                  <th className="py-1 font-normal">{t(m.redemptions.column.status)}</th>
                  <th className="py-1 font-normal">{t(m.member.expires)}</th>
                  <th className="py-1 font-normal" />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-border border-t">
                    <td className="py-1.5">{format.date(row.created_at)}</td>
                    <td className="py-1.5">{row.reward_name ?? t(m.member.checkoutPoints)}</td>
                    <td className="num py-1.5 text-right">{format.number(row.points)}</td>
                    <td className="py-1.5">
                      <StatusBadge tone={REDEMPTION_TONE[row.status]}>
                        {t(m.redemptions.status[row.status])}
                      </StatusBadge>
                    </td>
                    <td className="py-1.5">
                      {row.issued_expires_at === null ? null : format.date(row.issued_expires_at)}
                    </td>
                    <td className="flex justify-end gap-2 py-1.5">
                      {canWrite && row.status === 'pending_fulfillment' ? (
                        <Button
                          size="sm"
                          onClick={() => {
                            setFulfilling(row);
                          }}
                        >
                          {t(m.redemptions.fulfil)}
                        </Button>
                      ) : null}
                      {canAdjust &&
                      (row.status === 'issued' || row.status === 'pending_fulfillment') ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setCancelling(row);
                          }}
                        >
                          {t(m.redemptions.cancel)}
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
      {cancelling === null ? null : (
        <CancelRedemptionDialog
          onClose={() => {
            setCancelling(null);
          }}
          onSubmit={(reason, restore) => {
            const id = cancelling.id;
            setCancelling(null);
            void run(() =>
              callOperation(client, loyaltyRedemptionCancel, {
                id,
                reason,
                restore_points: restore,
              }),
            );
          }}
        />
      )}
      {fulfilling === null ? null : (
        <FulfilDialog
          onClose={() => {
            setFulfilling(null);
          }}
          onSubmit={(note) => {
            const id = fulfilling.id;
            setFulfilling(null);
            void run(() =>
              callOperation(client, loyaltyRedemptionMarkFulfilled, {
                id,
                ...(note === '' ? {} : { note }),
              }),
            );
          }}
        />
      )}
    </div>
  );
}

function CancelRedemptionDialog({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (reason: string, restore: boolean) => void;
}) {
  const t = useT();
  const [reason, setReason] = useState(t(m.redemptions.cancelReason));
  const [restore, setRestore] = useState(true);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t(m.redemptions.cancelTitle)}
      description={t(m.redemptions.cancelBody)}
      footer={
        <Button
          variant="danger"
          disabled={reason.trim() === ''}
          onClick={() => {
            onSubmit(reason.trim(), restore);
          }}
        >
          {t(m.redemptions.cancel)}
        </Button>
      }
    >
      <label className="flex flex-col gap-1 text-sm">
        {t(m.member.cancelReason)}
        <Input
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={restore} onCheckedChange={setRestore} />
        {t(m.member.restorePoints)}
      </label>
    </Dialog>
  );
}

function FulfilDialog({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (note: string) => void;
}) {
  const t = useT();
  const [note, setNote] = useState('');
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t(m.member.fulfilTitle)}
      footer={
        <Button
          variant="primary"
          onClick={() => {
            onSubmit(note.trim());
          }}
        >
          {t(m.redemptions.fulfil)}
        </Button>
      }
    >
      <label className="flex flex-col gap-1 text-sm">
        {t(m.member.fulfilNote)}
        <Input
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
      </label>
    </Dialog>
  );
}

/** The member's referral codes, the friends they referred and who referred them. */
export function ReferralsPanel({
  environmentId,
  member,
}: {
  environmentId: string;
  member: LoyaltyMember;
}) {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const { api } = router.options.context;
  const program = useQuery(referralProgramQuery(api, environmentId));
  const referrals = useQuery({
    ...memberReferralsQuery(api, environmentId, member.customer_id),
    enabled: program.data !== undefined && program.data !== null,
  });
  const title = t(m.member.referrals);
  if (program.isPending) {
    return <SectionCard hue="customer" icon={Users} title={title} loading />;
  }
  if (program.data === null || program.data === undefined) {
    return (
      <SectionCard hue="customer" icon={Users} title={title}>
        <p className="text-muted-fg px-4 py-3 text-sm">{t(m.member.referralsNeedProgram)}</p>
      </SectionCard>
    );
  }
  const data = referrals.data;
  return (
    <div data-testid="loyalty-member-referrals">
      <SectionCard hue="customer" icon={Users} title={title} loading={referrals.isPending}>
        {data === undefined ? null : (
          <div className="flex flex-col gap-3 px-4 py-3">
            {data.codes.map((code) => (
              <p key={code.id} className="flex flex-wrap items-center gap-2 text-sm">
                <Chip hue="customer" mono>
                  {code.code}
                </Chip>
                <span className="text-muted-fg">
                  {t(m.member.codeStats, {
                    clicks: format.number(code.click_count),
                    signups: format.number(code.signup_count),
                    rewarded: format.number(code.rewarded_count),
                  })}
                </span>
              </p>
            ))}
            <h3 className="text-xs font-semibold">{t(m.member.asReferrer)}</h3>
            {data.referred.length === 0 ? (
              <p className="text-muted-fg text-sm">{t(m.member.noReferrals)}</p>
            ) : (
              <ul className="flex flex-col gap-1 text-sm">
                {data.referred.map((referral) => (
                  <li key={referral.id} className="flex flex-wrap items-center gap-2">
                    <span className="text-muted-fg">{format.date(referral.created_at)}</span>
                    <span className="min-w-0 break-all">{referral.referee_email}</span>
                    <ReferralStatus referral={referral} />
                  </li>
                ))}
              </ul>
            )}
            <h3 className="text-xs font-semibold">{t(m.member.asFriend)}</h3>
            {data.referredBy.length === 0 ? (
              <p className="text-muted-fg text-sm">{t(m.member.noReferrals)}</p>
            ) : (
              <ul className="flex flex-col gap-1 text-sm">
                {data.referredBy.map((referral) => (
                  <li key={referral.id} className="flex flex-wrap items-center gap-2">
                    <span className="text-muted-fg">{format.date(referral.created_at)}</span>
                    <span className="num">{referral.code}</span>
                    <ReferralStatus referral={referral} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </SectionCard>
    </div>
  );
}

export function useMemberLots(environmentId: string, memberId: string) {
  const router = useRouter();
  const { api } = router.options.context;
  return useQuery(loyaltyLotsQuery(api, environmentId, memberId));
}
