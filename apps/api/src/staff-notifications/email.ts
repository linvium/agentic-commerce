import { db, schema, sql } from '@commerce/db';
import type { AlertEnvironment } from './router.js';
import type { StaffNotificationsDependencies } from './ports.js';

// F25 §8.6.2 the emails of staff alerts, through the platform mailer (BR-F25-27): single ones as
// soon as they are due, digests on the hour or at 08:00 where the person is (BR-F25-28).

/** BR-F25-27: tried again after 1 min, 10 min and 1 h. */
const RETRY_MINUTES = [1, 10, 60];
/** BR-F25-28: a digest lists this many. */
const DIGEST_LINES = 50;
const DIGEST_HOUR = 8;

type Recipient = {
  user_id: string;
  email: string;
  language: string;
  timezone: string;
  /** No longer an active member: nothing is sent to them. */
  active: boolean;
};

async function recipientsOf(ids: readonly string[]): Promise<Map<string, Recipient>> {
  const found = await db.execute<Recipient>(sql`
    select u.id as user_id, u.email::text as email, u.dashboard_language as language, u.timezone,
           (u.status = 'active' and coalesce(m.status = 'active', false)) as active
      from user_account u left join organization_member m on m.user_account_id = u.id
     where u.id in (${sql.join(
       ids.map((id) => sql`${id}::uuid`),
       sql`, `,
     )})`);
  return new Map(found.rows.map((row) => [row.user_id, row]));
}

type Place = { name: string; url: string };
async function placeOf(
  deps: StaffNotificationsDependencies,
  environment: AlertEnvironment,
): Promise<Place> {
  const found = await db.execute<{ name: string; org: string; store: string; env: string }>(sql`
    select s.name, o.slug as org, s.slug as store, e.slug as env
      from environment e join store s on s.id = e.store_id
      join organization o on o.id = e.organization_id
     where e.id = ${environment.id}::uuid`);
  const row = found.rows[0];
  const base = deps.dashboardBaseUrl.replace(/\/$/, '');
  return row
    ? { name: row.name, url: `${base}/${row.org}/${row.store}/${row.env}` }
    : { name: '', url: base };
}

/** The last 08:00 at `timezone`, as an instant. */
export function lastDigestTime(now: Date, timezone: string): Date {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hourCycle: 'h23',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    }).formatToParts(now);
  } catch {
    return lastDigestTime(now, 'UTC');
  }
  const part = (type: string) => Number(parts.find((entry) => entry.type === type)?.value ?? 0);
  const sinceMidnight = part('hour') * 3600 + part('minute') * 60 + part('second');
  const sinceDigest = (sinceMidnight - DIGEST_HOUR * 3600 + 86_400) % 86_400;
  return new Date(Math.floor(now.getTime() / 1000) * 1000 - sinceDigest * 1000);
}

const lastHour = (now: Date) => new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000);

type Row = schema.StaffNotificationRow;
const table = schema.staffNotification;
const idsOf = (rows: readonly Row[]) =>
  sql`${table.id} in (${sql.join(
    rows.map((row) => sql`${row.id}::uuid`),
    sql`, `,
  )})`;

/** The outcome of one message for the notifications it carried. */
async function settle(
  deps: StaffNotificationsDependencies,
  rows: readonly Row[],
  done: 'sent' | 'digested',
  send: () => Promise<void>,
): Promise<void> {
  try {
    await send();
    await db.update(table).set({ email_status: done, emailed_at: deps.now() }).where(idsOf(rows));
  } catch {
    const attempts = Math.max(...rows.map((row) => row.email_attempts)) + 1;
    const wait = RETRY_MINUTES[attempts - 1];
    await db
      .update(table)
      .set({
        email_attempts: attempts,
        ...(wait === undefined
          ? { email_status: 'failed' as const }
          : { email_next_at: new Date(deps.now().getTime() + wait * 60_000) }),
      })
      .where(idsOf(rows));
  }
}

/** Sends what is due in the environment in scope. Returns how many messages went out. */
export async function sendDue(
  deps: StaffNotificationsDependencies,
  environment: AlertEnvironment,
): Promise<number> {
  const { mailer } = deps;
  if (mailer === null) return 0;
  const now = deps.now();
  const waiting = await db
    .select()
    .from(table)
    .where(
      sql`${table.email_status} in ('pending', 'digest_pending')
        and (${table.email_next_at} is null or ${table.email_next_at} <= ${now})`,
    )
    .orderBy(table.alert_type, table.created_at)
    .limit(1000)
    .for('update', { skipLocked: true });
  if (waiting.length === 0) return 0;
  const people = await recipientsOf([...new Set(waiting.map((row) => row.recipient_user_id))]);
  const place = await placeOf(deps, environment);
  let sent = 0;
  const digests = new Map<string, Row[]>();
  for (const row of waiting) {
    const person = people.get(row.recipient_user_id);
    if (!person?.active) {
      await db
        .update(table)
        .set({ email_status: 'suppressed' })
        .where(idsOf([row]));
      continue;
    }
    if (row.email_status === 'digest_pending') {
      const due =
        row.email_delivery === 'hourly_digest'
          ? lastHour(now)
          : lastDigestTime(now, person.timezone);
      if (row.created_at >= due) continue;
      const key = `${row.recipient_user_id}:${row.email_delivery}`;
      digests.set(key, [...(digests.get(key) ?? []), row]);
      continue;
    }
    await settle(deps, [row], 'sent', () =>
      mailer.send({
        template: 'staff_alert',
        to: person.email,
        locale: person.language,
        params: {
          title: row.title,
          body: row.body ?? '',
          open_url: `${place.url}${row.link?.route ?? ''}`,
        },
      }),
    );
    sent += 1;
  }
  for (const rows of digests.values()) {
    const person = people.get(rows[0]?.recipient_user_id ?? '');
    if (!person) continue;
    const lines = rows.slice(0, DIGEST_LINES).map((row) => row.title);
    if (rows.length > DIGEST_LINES) lines.push(`+${String(rows.length - DIGEST_LINES)}`);
    await settle(deps, rows, 'digested', () =>
      mailer.send({
        template: 'staff_alert_digest',
        to: person.email,
        locale: person.language,
        params: {
          store_name: place.name,
          count: String(rows.length),
          items: lines.join('\n'),
          open_url: place.url,
        },
      }),
    );
    sent += 1;
  }
  return sent;
}
