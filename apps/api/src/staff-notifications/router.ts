import {
  ALERT_COLLAPSE_MS,
  DEFAULT_OVERDUE_HOURS,
  encodePublicId,
  resolveRecipients,
  staffAlertType,
} from '@commerce/contracts';
import { db, runCrossEnv, runInScope, schema, sql } from '@commerce/db';
import { formatMoney, Translator } from '@commerce/messages/runtime';
import type { StaffMember } from '../automations/notification-ports.js';
import type { ServerMessages } from '../i18n/server-messages.js';
import { alertsOf, type Alert, type AlertParams } from './alerts.js';
import { sendDue } from './email.js';
import { ALERT_TEXTS, type AlertText, type AlertTextKey } from './messages.js';
import type { StaffNotificationsDependencies } from './ports.js';

// F25 §8.6 the notification router (slice F25.9). The worker stores the events alerts listen to in
// `staff_alert_signal`; the job `staff_alerts.route` (every 2 s, run by the API) decides who hears
// about each, by permission, channel and personal preferences (F05 §8.9), and writes their inbox.

export const STAFF_ALERTS_JOB = 'staff_alerts.route';
export const STAFF_ALERTS_SWEEP_JOB = 'staff_alerts.sweep';
const BATCH = 100;
const HOUR_MS = 3_600_000;
const MAX_ATTEMPTS = 5;
const SIGNAL_RETENTION_DAYS = 7;
const DEFAULT_RETENTION_DAYS = 90;
const DAY_MS = 86_400_000;

export type AlertEnvironment = {
  id: string;
  organizationId: string;
  storeId: string;
  kind: string;
};
type Deps = StaffNotificationsDependencies;

/** The dashboard language of each recipient; F19's member directory carries the formatting locale. */
async function languagesOf(ids: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const found = await db.execute<{ id: string; language: string }>(sql`
    select id, dashboard_language as language from user_account
     where id in (${sql.join(
       ids.map((id) => sql`${id}::uuid`),
       sql`, `,
     )})`);
  return new Map(found.rows.map((row) => [row.id, row.language]));
}

export async function languageOf(userId: string): Promise<string> {
  return (await languagesOf([userId])).get(userId) ?? 'en';
}

export async function renderAlert(
  messages: ServerMessages | undefined,
  language: string,
  key: AlertTextKey,
  params: AlertParams,
  count = 1,
): Promise<{ title: string; body: string | null }> {
  // Without published catalogs the English text of the code is used.
  const translator = messages
    ? await messages.translator({ language }, ['notifications'])
    : new Translator({ locale: 'en', lookup: () => undefined });
  const values = {
    ...params.values,
    count,
    ...(params.money && {
      total: formatMoney(params.money.amount, params.money.currency, translator.formatting),
    }),
  };
  const texts: AlertText = ALERT_TEXTS[key];
  const render = (message: AlertText['title'], max: number) =>
    translator.key(message.key, values, message.source).slice(0, max);
  return {
    title: render(texts.title, 200),
    body: texts.body ? render(texts.body, 1000) || null : null,
  };
}

async function retentionDays(): Promise<number> {
  const found = await db.execute<{ days: number | null }>(sql`
    select (data_retention ->> 'staff_notification_days')::int as days from store_settings limit 1`);
  return found.rows[0]?.days ?? DEFAULT_RETENTION_DAYS;
}

type StoredParams = AlertParams & { text: AlertTextKey; subjects: string[] };
/** Enough to say how many items are low on stock; the count stops growing there. */
const MAX_SUBJECTS = 200;

/** F25 §15: more of one alert type than this in an hour are counted on the last one. */
const MAX_PER_HOUR = 100;

async function isFlooded(deps: Pick<Deps, 'now'>, alert: Alert, userId: string): Promise<boolean> {
  const found = await db.execute<{ total: number }>(sql`
    select count(*)::int as total from staff_notification
     where recipient_user_id = ${userId}::uuid and alert_type = ${alert.alertType}
       and last_occurred_at > ${new Date(deps.now().getTime() - HOUR_MS)}
       and created_at > ${new Date(deps.now().getTime() - HOUR_MS)}`);
  return (found.rows[0]?.total ?? 0) >= MAX_PER_HOUR;
}

/**
 * BR-F25-25: counts a repeated alert on the unread notification of its group, when there is one;
 * in a flood on the last unread one of its type.
 */
async function collapse(
  deps: Pick<Deps, 'now'>,
  messages: ServerMessages | undefined,
  alert: Alert,
  recipient: { userId: string; language: string; inApp: boolean },
  occurredAt: Date,
): Promise<boolean> {
  const flooded = await isFlooded(deps, alert, recipient.userId);
  const type = schema.staffNotification.alert_type;
  const group = schema.staffNotification.group_key;
  const window = flooded ? HOUR_MS : ALERT_COLLAPSE_MS[alert.alertType];
  if (!flooded && (alert.groupKey === null || window === undefined)) return false;
  const since = new Date(deps.now().getTime() - (window ?? HOUR_MS));
  const [open] = await db
    .select()
    .from(schema.staffNotification)
    .where(
      sql`${schema.staffNotification.recipient_user_id} = ${recipient.userId}::uuid
        and ${flooded ? sql`${type} = ${alert.alertType}` : sql`${group} = ${alert.groupKey}`}
        and ${schema.staffNotification.in_app} = ${recipient.inApp}
        and ${schema.staffNotification.read_at} is null
        and ${schema.staffNotification.archived_at} is null
        and ${schema.staffNotification.created_at} > ${since}`,
    )
    .orderBy(sql`${schema.staffNotification.created_at} desc, ${schema.staffNotification.id} desc`)
    .limit(1)
    .for('update');
  if (!open) return false;
  const before = open.params as unknown as StoredParams;
  const subjects = [...new Set([...before.subjects, alert.params.subject])].slice(0, MAX_SUBJECTS);
  const rendered = await renderAlert(
    messages,
    recipient.language,
    alert.text,
    alert.params,
    subjects.length,
  );
  await db
    .update(schema.staffNotification)
    .set({
      ...rendered,
      params: { ...alert.params, text: alert.text, subjects },
      occurrence_count: sql`${schema.staffNotification.occurrence_count} + 1`,
      last_occurred_at: occurredAt,
    })
    .where(sql`${schema.staffNotification.id} = ${open.id}::uuid`);
  return true;
}

/** BR-F25-25: one immediate email per group and window, also when the person has read the first. */
async function emailedLately(
  deps: Pick<Deps, 'now'>,
  alert: Alert,
  userId: string,
): Promise<boolean> {
  const window = ALERT_COLLAPSE_MS[alert.alertType];
  if (alert.groupKey === null || window === undefined) return false;
  const found = await db.execute(sql`
    select 1 from staff_notification
     where recipient_user_id = ${userId}::uuid and group_key = ${alert.groupKey}
       and email_status in ('pending', 'sent')
       and created_at > ${new Date(deps.now().getTime() - window)} limit 1`);
  return found.rows.length > 0;
}

/** Writes one alert into the inbox of everyone it is for. */
export async function routeAlert(
  deps: Deps,
  messages: ServerMessages | undefined,
  alert: Alert,
  context: { members: readonly StaffMember[]; actorId: string | null; occurredAt: Date },
): Promise<number> {
  const entry = staffAlertType(alert.alertType);
  if (!entry) return 0;
  const recipients = resolveRecipients({
    alertType: alert.alertType,
    event: alert.event,
    members: context.members,
    preferences: await deps.members.preferences(alert.alertType),
    now: deps.now(),
  }).filter(
    (recipient): recipient is typeof recipient & { userId: string } =>
      recipient.userId !== null &&
      (recipient.in_app || recipient.send_email) &&
      (alert.tellsActor === true || recipient.userId !== context.actorId),
  );
  if (recipients.length === 0) return 0;
  const languages = await languagesOf(recipients.map((recipient) => recipient.userId));
  // F19 sends the immediate emails of the alerts it has a template for.
  const mailedByF19 =
    deps.mailer !== null &&
    (await deps.merchantMail.mails(alert.alertType, alert.event.channelId ?? null));
  const expiresAt = new Date(deps.now().getTime() + (await retentionDays()) * DAY_MS);
  let written = 0;
  for (const recipient of recipients) {
    const language = languages.get(recipient.userId) ?? 'en';
    const immediate = recipient.delivery === 'immediate';
    const emails =
      recipient.send_email &&
      deps.mailer !== null &&
      !(immediate && mailedByF19) &&
      !(immediate && (await emailedLately(deps, alert, recipient.userId)));
    if (!recipient.in_app && !emails) continue;
    const target = { userId: recipient.userId, language, inApp: recipient.in_app };
    if (await collapse(deps, messages, alert, target, context.occurredAt)) {
      written += 1;
      continue;
    }
    const rendered = await renderAlert(messages, language, alert.text, alert.params);
    const inserted = await db
      .insert(schema.staffNotification)
      .values({
        recipient_user_id: recipient.userId,
        alert_type: alert.alertType,
        severity: entry.severity,
        ...rendered,
        params: { ...alert.params, text: alert.text, subjects: [alert.params.subject] },
        link: alert.link,
        source_event_id: alert.sourceId,
        group_key: alert.groupKey,
        last_occurred_at: context.occurredAt,
        in_app: recipient.in_app,
        email_status: emails ? (immediate ? 'pending' : 'digest_pending') : 'not_requested',
        email_delivery: recipient.delivery,
        expires_at: expiresAt,
        created_at: deps.now(),
      })
      .onConflictDoNothing()
      .returning({ id: schema.staffNotification.id });
    written += inserted.length;
  }
  return written;
}

const reasonOf = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, 1000);

/** The waiting events of the environment in scope, oldest first. */
export async function routeSignals(
  deps: Deps,
  messages: ServerMessages | undefined,
  environment: AlertEnvironment,
): Promise<number> {
  const table = schema.staffAlertSignal;
  const pending = await db
    .select()
    .from(table)
    .where(sql`${table.status} = 'pending'`)
    .orderBy(table.created_at)
    .limit(BATCH)
    .for('update', { skipLocked: true });
  if (pending.length === 0) return 0;
  const members = await deps.members.members(environment);
  for (const signal of pending) {
    const where = sql`${table.event_id} = ${signal.event_id}::uuid`;
    try {
      // A savepoint: a failed event must not take the others of the batch with it.
      await db.transaction(async () => {
        for (const alert of await alertsOf(deps, signal)) {
          await routeAlert(deps, messages, alert, {
            members,
            actorId: signal.actor_type === 'user' ? signal.actor_id : null,
            occurredAt: signal.occurred_at,
          });
        }
      });
      await db.update(table).set({ status: 'done', data: {} }).where(where);
    } catch (error) {
      const attempts = signal.attempts + 1;
      await db
        .update(table)
        .set({
          attempts,
          status: attempts >= MAX_ATTEMPTS ? 'failed' : 'pending',
          last_error: reasonOf(error),
        })
        .where(where);
    }
  }
  return pending.length;
}

/** §5.14.1 `order.awaiting_fulfillment_overdue`: once per order and person. */
export async function routeWaitingOrders(
  deps: Deps,
  messages: ServerMessages | undefined,
  environment: AlertEnvironment,
): Promise<number> {
  const alertType = 'order.awaiting_fulfillment_overdue';
  const chosen = [...(await deps.members.preferences(alertType)).values()]
    .map((preference) => preference.config['hours'])
    .filter((hours): hours is number => typeof hours === 'number');
  const waiting = await deps.orders.waiting(Math.min(DEFAULT_OVERDUE_HOURS, ...chosen), deps.now());
  if (waiting.length === 0) return 0;
  const members = await deps.members.members(environment);
  let written = 0;
  for (const order of waiting) {
    const id = encodePublicId('ord', order.id);
    written += await routeAlert(
      deps,
      messages,
      {
        alertType,
        text: alertType,
        params: { subject: id, values: { number: order.number, hours: order.hours } },
        link: { route: `/orders/${id}`, entity_type: 'order', entity_id: id },
        groupKey: null,
        event: { channelId: order.channelId, data: { hours_waiting: order.hours } },
        sourceId: order.id,
      },
      { members, actorId: null, occurredAt: deps.now() },
    );
  }
  return written;
}

type EnvironmentRow = { id: string; organization_id: string; store_id: string; type: string };

async function eachEnvironment(
  rows: readonly EnvironmentRow[],
  run: (environment: AlertEnvironment) => Promise<number>,
): Promise<number> {
  let handled = 0;
  for (const row of rows) {
    handled += await runInScope(
      { kind: 'environment', organizationId: row.organization_id, environmentId: row.id },
      () =>
        run({
          id: row.id,
          organizationId: row.organization_id,
          storeId: row.store_id,
          kind: row.type,
        }),
    );
  }
  return handled;
}

/** Job `staff_alerts.route`: new events into inboxes, then the emails and digests that are due. */
export async function staffAlertsTick(deps: Deps, messages?: ServerMessages): Promise<number> {
  const rows = await runCrossEnv('staff_alerts', async () => {
    const found = await db.execute<EnvironmentRow>(sql`
      select e.id, e.organization_id, e.store_id, e.type from environment e
       where exists (select 1 from staff_alert_signal s
                      where s.environment_id = e.id and s.status = 'pending')
          or exists (select 1 from staff_notification n
                      where n.environment_id = e.id
                        and n.email_status in ('pending', 'digest_pending'))
       limit 500`);
    return found.rows;
  });
  return eachEnvironment(rows, async (environment) => {
    const routed = await routeSignals(deps, messages, environment);
    return routed + (await sendDue(deps, environment));
  });
}

/** Job `staff_alerts.sweep`: orders waiting too long, and what is past its retention. */
export async function staffAlertsSweep(deps: Deps, messages?: ServerMessages): Promise<number> {
  const rows = await runCrossEnv('staff_alerts', async () => {
    const found = await db.execute<EnvironmentRow>(sql`
      select id, organization_id, store_id, type from environment where status = 'active'`);
    return found.rows;
  });
  return eachEnvironment(rows, async (environment) => {
    await db.execute(sql`delete from staff_notification where expires_at < ${deps.now()}`);
    await db.execute(sql`
      delete from staff_alert_signal
       where status <> 'pending'
         and created_at < ${deps.now()}::timestamptz - make_interval(days => ${SIGNAL_RETENTION_DAYS})`);
    return routeWaitingOrders(deps, messages, environment);
  });
}
