import { asc, db, eq, inArray, schema, sql } from '@commerce/db';
import {
  repoint,
  touched,
  type CustomerMove,
  type MergeOutcome,
  type MergeRun,
  type MergeWarning,
} from '../customers/privacy/personal-data.js';
import { refreshMemberCaches } from './points.js';
import { setStatus } from './referrals.js';
import { activeTiers, evaluateUpgrade } from './tiers.js';

// F14 §8.18, F20 (slice F14.9): the loyalty data of two customers becoming one. The ledger and the
// lots move as they are, so points keep their expiry and an order refunded later still finds what
// it earned.

type MemberRow = schema.LoyaltyMemberRow;
type ReferralRow = schema.ReferralRow;

const later = (a: Date | null, b: Date | null) => (!a || (b && b > a) ? b : a);

/** A suspension holds for the person; otherwise one running membership is enough. */
function statusOf(source: MemberRow, target: MemberRow): Partial<MemberRow> {
  const suspended = [target, source].find((member) => member.status === 'suspended');
  if (suspended) {
    return { status: 'suspended', suspended_reason: suspended.suspended_reason };
  }
  if (target.status === 'active' || source.status !== 'active') return {};
  return { status: 'active', opted_out_at: null, closed_at: null };
}

/** The ledgers as one: each entry's balance is that of both members at its time. */
async function joinLedgers(source: MemberRow, target: MemberRow): Promise<void> {
  await touched(sql`
    with steps as (
      select id, occurred_at,
        balance_after_available - lag(balance_after_available, 1, 0) over own as available,
        balance_after_pending - lag(balance_after_pending, 1, 0) over own as pending
      from loyalty_points_ledger
      where member_id in (${source.id}::uuid, ${target.id}::uuid)
      window own as (partition by member_id order by occurred_at, id)),
    joined as (
      select id, sum(available) over (order by occurred_at, id) as available,
        sum(pending) over (order by occurred_at, id) as pending
      from steps)
    update loyalty_points_ledger l
      set balance_after_available = j.available, balance_after_pending = j.pending
    from joined j where l.id = j.id`);
  await touched(sql`
    update loyalty_points_ledger
      set member_id = ${target.id}::uuid, customer_id = ${target.customer_id}::uuid
    where member_id = ${source.id}::uuid`);
  await touched(sql`
    update loyalty_redemption
      set member_id = ${target.id}::uuid, customer_id = ${target.customer_id}::uuid
    where member_id = ${source.id}::uuid`);
  for (const table of ['loyalty_points_lot', 'loyalty_tier_history']) {
    await repoint(table, { sourceId: source.id, targetId: target.id }, 'member_id');
  }
}

async function joinMembers(source: MemberRow, target: MemberRow, run: MergeRun): Promise<void> {
  const [program] = await db
    .select()
    .from(schema.loyaltyProgram)
    .where(eq(schema.loyaltyProgram.id, target.program_id));
  if (!program) return;
  await joinLedgers(source, target);
  const ladder = await activeTiers(program.id);
  const rank = (member: MemberRow) => ladder.find((tier) => tier.id === member.tier_id)?.rank ?? -1;
  const kept = rank(source) > rank(target) ? source : target;
  await refreshMemberCaches(target.id, {
    ...statusOf(source, target),
    balance_held: target.balance_held + source.balance_held,
    points_debt: target.points_debt + source.points_debt,
    lifetime_points_earned: target.lifetime_points_earned + source.lifetime_points_earned,
    lifetime_points_redeemed: target.lifetime_points_redeemed + source.lifetime_points_redeemed,
    lifetime_points_expired: target.lifetime_points_expired + source.lifetime_points_expired,
    enrolled_at: source.enrolled_at < target.enrolled_at ? source.enrolled_at : target.enrolled_at,
    last_activity_at: later(target.last_activity_at, source.last_activity_at),
    birth_date_changed_at: later(target.birth_date_changed_at, source.birth_date_changed_at),
    last_birthday_award_year:
      Math.max(target.last_birthday_award_year ?? 0, source.last_birthday_award_year ?? 0) || null,
    first_order_awarded: target.first_order_awarded || source.first_order_awarded,
    newsletter_awarded: target.newsletter_awarded || source.newsletter_awarded,
    tier_id: kept.tier_id,
    tier_achieved_at: kept.tier_achieved_at,
    tier_valid_until: kept.tier_valid_until,
    tier_grace_until: kept.tier_grace_until,
    tier_locked_until: kept.tier_locked_until,
  });
  await db.delete(schema.loyaltyMember).where(eq(schema.loyaltyMember.id, source.id));
  // Together they may have reached a tier neither had (BR-F20-41).
  await evaluateUpgrade(run.context, program, target.id, run.now, 'qualification', ladder);
}

/** Answers the points (available and pending) that changed hands. */
async function mergeMembers(move: CustomerMove, run: MergeRun): Promise<number> {
  const members = await db
    .select()
    .from(schema.loyaltyMember)
    .where(inArray(schema.loyaltyMember.customer_id, [move.sourceId, move.targetId]))
    .orderBy(asc(schema.loyaltyMember.id))
    .for('update');
  let points = 0;
  for (const source of members.filter((member) => member.customer_id === move.sourceId)) {
    points += source.balance_available + source.balance_pending;
    const target = members.find(
      (member) => member.customer_id === move.targetId && member.program_id === source.program_id,
    );
    if (target) await joinMembers(source, target, run);
  }
  // Programs only the source was in.
  await repoint('loyalty_member', move);
  await repoint('loyalty_points_ledger', move);
  await repoint('loyalty_redemption', move);
  return points;
}

/** Referrals whose reward is still to come. */
const OPEN = ['pending', 'awaiting_qualification', 'on_hold', 'qualified'];

async function mergeReferrals(
  move: CustomerMove,
  run: MergeRun,
): Promise<{ moved: number; rejected: number; codes: number }> {
  const referral = schema.referral;
  const both = [move.sourceId, move.targetId];
  const rows = await db
    .select()
    .from(referral)
    .where(
      sql`${inArray(referral.referrer_customer_id, both)} or ${inArray(referral.referee_customer_id, both)}`,
    )
    .orderBy(asc(referral.id))
    .for('update');
  let rejected = 0;
  const reject = async (row: ReferralRow, reason: schema.ReferralRejectedReason) => {
    await setStatus(run.context, row, { status: 'rejected', rejected_reason: reason }, run.now);
    rejected += 1;
  };
  const isOurs = (id: string | null) => id !== null && both.includes(id);
  const between = (row: ReferralRow) =>
    isOurs(row.referrer_customer_id) && isOurs(row.referee_customer_id);
  for (const row of rows) {
    if (between(row) && OPEN.includes(row.status)) await reject(row, 'self_referral');
  }
  // One friend is invited once (`referral_live_referee`): a rewarded invitation stays, and of two
  // open ones the target's.
  const live = (customerId: string) =>
    rows.find(
      (row) =>
        row.referee_customer_id === customerId &&
        !['rejected', 'expired'].includes(row.status) &&
        !(between(row) && OPEN.includes(row.status)),
    );
  const [mine, theirs] = [live(move.targetId), live(move.sourceId)];
  let stays: string | null = null;
  if (mine && theirs) {
    if (OPEN.includes(theirs.status)) await reject(theirs, 'existing_customer');
    else if (OPEN.includes(mine.status)) await reject(mine, 'existing_customer');
    // Both were rewarded: the source's stays as the record of what happened.
    else stays = theirs.id;
  }
  const moved =
    (await repoint('referral', move, 'referrer_customer_id')) +
    (await touched(sql`
      update referral set referee_customer_id = ${move.targetId}::uuid
      where referee_customer_id = ${move.sourceId}::uuid
        and id is distinct from ${stays}::uuid`));
  // One personal code per program (`referral_code_customer`): links with the source's stop working.
  const codes = await touched(sql`
    update referral_code s set status = 'disabled', updated_at = now()
    where s.customer_id = ${move.sourceId}::uuid and s.status = 'active' and not s.is_vanity
      and exists (select 1 from referral_code t
        where t.customer_id = ${move.targetId}::uuid and t.status = 'active' and not t.is_vanity
          and t.referral_program_id = s.referral_program_id)`);
  await repoint('referral_code', move);
  await repoint('referral_invitation', move);
  return { moved, rejected, codes };
}

export async function mergeLoyalty(move: CustomerMove, run: MergeRun): Promise<MergeOutcome> {
  const points = await mergeMembers(move, run);
  const referrals = await mergeReferrals(move, run);
  const warnings: MergeWarning[] = [];
  if (referrals.rejected > 0) {
    warnings.push({ code: 'referral_rejected', count: referrals.rejected, detail: null });
  }
  if (referrals.codes > 0) {
    warnings.push({ code: 'referral_code_disabled', count: referrals.codes, detail: null });
  }
  return { moved: { loyalty_points: points, referrals: referrals.moved }, warnings };
}
