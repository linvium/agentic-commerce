import { encodePublicId } from '@commerce/contracts';
import { and, db, eq, inArray, schema, sql } from '@commerce/db';
import {
  repoint,
  touched,
  type CustomerMove,
  type MergeOutcome,
  type MergeRun,
  type MergeWarning,
} from '../customers/privacy/personal-data.js';
import { endEnrollment } from '../journeys/runtime.js';
import { setConsent } from './consent.js';

// F19 §8.1.3, F14 §8.18 (slice F14.9): the messages, consents, audiences and automations of two
// customers becoming one.

type ConsentRow = schema.MessagingConsentRow;

const time = (date: Date | null) => date?.getTime() ?? 0;

/** Whether the source's choice replaces the target's for one channel and topic. */
function sourceWins(source: ConsentRow, target: ConsentRow | undefined): boolean {
  if (source.status === 'unsubscribed') {
    // At the same moment the more restrictive one counts.
    return (
      target?.status !== 'unsubscribed' &&
      (target?.status !== 'subscribed' || time(source.revoked_at) >= time(target.consented_at))
    );
  }
  if (source.status !== 'subscribed') return false;
  if (target?.status === 'unsubscribed') return time(source.consented_at) > time(target.revoked_at);
  return target?.status !== 'subscribed' || time(source.consented_at) > time(target.consented_at);
}

async function mergeConsents(
  move: CustomerMove,
  run: MergeRun,
): Promise<{ moved: number; refused: number }> {
  const consent = schema.messagingConsent;
  const rows = await db
    .select()
    .from(consent)
    .where(inArray(consent.customer_id, [move.sourceId, move.targetId]))
    .orderBy(consent.id)
    .for('update');
  const topicIds = rows.flatMap((row) => (row.topic_id === null ? [] : [row.topic_id]));
  const topics =
    topicIds.length === 0
      ? []
      : await db
          .select()
          .from(schema.subscriptionTopic)
          .where(inArray(schema.subscriptionTopic.id, topicIds));
  let moved = 0;
  let refused = 0;
  for (const source of rows.filter((row) => row.customer_id === move.sourceId)) {
    const target = rows.find(
      (row) =>
        row.customer_id === move.targetId &&
        row.channel === source.channel &&
        row.topic_id === source.topic_id,
    );
    if (!sourceWins(source, target)) continue;
    // BR-F19-75: an opt-in counts for the address it was given for. Two emails always differ.
    const sameAddress =
      source.channel === 'push' ||
      (source.channel !== 'email' &&
        move.sourcePhone !== null &&
        move.sourcePhone === move.target.phone);
    if (source.status === 'subscribed' && !sameAddress) {
      if (target?.status !== 'subscribed') refused += 1;
      continue;
    }
    const topic = topics.find((entry) => entry.id === source.topic_id) ?? null;
    const { row } = await setConsent(
      { now: () => run.now },
      source.environment_id,
      run.context,
      move.targetId,
      source.channel,
      topic,
      {
        status: source.status,
        source: 'merge',
        consentText: source.consent_text,
        // An opt-out holds for the person, whatever the address was.
        ...(source.status === 'subscribed' ? { addressHash: source.address_hash } : {}),
        channelId: source.channel_id,
      },
    );
    // The proof is when and how the person chose, not the merge.
    await db
      .update(consent)
      .set({
        consented_at: source.consented_at,
        revoked_at: source.revoked_at,
        double_opt_in_confirmed_at: source.double_opt_in_confirmed_at,
        ip_address: source.ip_address,
        user_agent: source.user_agent,
      })
      .where(eq(consent.id, row.id));
    moved += 1;
  }
  await repoint('messaging_consent_event', move);
  await db.delete(consent).where(eq(consent.customer_id, move.sourceId));
  return { moved, refused };
}

/** Of two runs of one automation the older stays; answers how many ended. */
async function mergeEnrollments(move: CustomerMove, run: MergeRun): Promise<number> {
  const enrollment = schema.journeyEnrollment;
  const running = await db
    .select()
    .from(enrollment)
    .where(
      and(
        inArray(enrollment.customer_id, [move.sourceId, move.targetId]),
        inArray(enrollment.status, ['active', 'waiting']),
      ),
    )
    .orderBy(enrollment.entered_at, enrollment.id)
    .for('update');
  const seen = new Set<string>();
  let ended = 0;
  for (const row of running) {
    const key = `${row.journey_id}|${row.concurrency_value}`;
    if (seen.has(key)) {
      await endEnrollment(row, 'exited', 'merged_duplicate', null, run.now);
      ended += 1;
    }
    seen.add(key);
  }
  await repoint('journey_enrollment', move);
  return ended;
}

/** Attributes: the target's win, the source's fill the blanks; traits are computed again. */
async function mergeProfile(move: CustomerMove): Promise<void> {
  const joined = await touched(sql`
    update customer_profile t set
      attributes = s.attributes || t.attributes, traits_computed_at = null,
      timezone = coalesce(t.timezone, s.timezone),
      timezone_source = case when t.timezone is null then s.timezone_source
        else t.timezone_source end,
      locale = coalesce(t.locale, s.locale),
      first_seen_at = least(t.first_seen_at, s.first_seen_at),
      last_seen_at = greatest(t.last_seen_at, s.last_seen_at),
      last_email_open_at = greatest(t.last_email_open_at, s.last_email_open_at),
      last_email_click_at = greatest(t.last_email_click_at, s.last_email_click_at),
      version = t.version + 1, updated_at = now()
    from customer_profile s
    where t.customer_id = ${move.targetId}::uuid and s.customer_id = ${move.sourceId}::uuid`);
  if (joined > 0) {
    await touched(sql`delete from customer_profile where customer_id = ${move.sourceId}::uuid`);
  } else await repoint('customer_profile', move);
}

export async function mergeMessaging(move: CustomerMove, run: MergeRun): Promise<MergeOutcome> {
  const consents = await mergeConsents(move, run);
  const ended = await mergeEnrollments(move, run);
  await mergeProfile(move);
  const messages = await repoint('message', move);
  await repoint('message_event', move);
  await repoint('conversion_attribution', move);
  // Stored events that wait for a notification, by the id an event carries.
  await touched(sql`
    update notification_trigger set subject_id = ${encodePublicId('cus', move.targetId)}
    where subject_id in (${move.sourceId}, ${encodePublicId('cus', move.sourceId)})`);
  // A broadcast both wait for goes out once.
  await touched(sql`
    delete from broadcast_recipient s where s.customer_id = ${move.sourceId}::uuid and exists (
      select 1 from broadcast_recipient t
      where t.broadcast_id = s.broadcast_id and t.customer_id = ${move.targetId}::uuid)`);
  await repoint('broadcast_recipient', move);
  // Audiences are computed: the next run finds the target, and the source is in none.
  await touched(
    sql`delete from segment_membership where customer_id = ${move.sourceId}::uuid and exited_at is null`,
  );
  await repoint('segment_membership', move);
  const warnings: MergeWarning[] = [];
  if (consents.refused > 0) {
    warnings.push({ code: 'consent_not_moved', count: consents.refused, detail: null });
  }
  if (ended > 0) warnings.push({ code: 'automation_ended', count: ended, detail: null });
  return { moved: { messages, consents: consents.moved }, warnings };
}
