import type { StaffAlertType } from '@commerce/contracts';
import { db, schema, sql } from '@commerce/db';
import type { ServerMessages } from '../i18n/server-messages.js';
import { sendDue } from './email.js';
import type { StaffNotificationsDependencies } from './ports.js';
import { languageOf, renderAlert, type AlertEnvironment } from './router.js';

/** How long a sample stays in the inbox. */
const SAMPLE_DAYS = 7;

/**
 * `staff_notification_preference.test`: one sample to the caller. False when the way it should go
 * is not set up: no platform mailer, or Slack, which has no connection yet.
 */
export async function sendSample(
  deps: StaffNotificationsDependencies,
  messages: ServerMessages | undefined,
  environment: AlertEnvironment,
  sample: { userId: string; entry: StaffAlertType; delivery: 'in_app' | 'email' | 'slack' },
): Promise<boolean> {
  const inApp = sample.delivery === 'in_app';
  if (!inApp && (sample.delivery === 'slack' || deps.mailer === null)) return false;
  const params = { subject: sample.userId, values: {} };
  const rendered = await renderAlert(messages, await languageOf(sample.userId), 'test', params);
  const [row] = await db
    .insert(schema.staffNotification)
    .values({
      recipient_user_id: sample.userId,
      alert_type: sample.entry.key,
      severity: 'info',
      ...rendered,
      params: { ...params, text: 'test', subjects: [sample.userId] },
      in_app: inApp,
      email_status: inApp ? 'not_requested' : 'pending',
      last_occurred_at: deps.now(),
      created_at: deps.now(),
      expires_at: new Date(deps.now().getTime() + SAMPLE_DAYS * 86_400_000),
    })
    .returning({ id: schema.staffNotification.id });
  if (inApp) return true;
  await sendDue(deps, environment);
  const [after] = await db
    .select({ status: schema.staffNotification.email_status })
    .from(schema.staffNotification)
    .where(sql`${schema.staffNotification.id} = ${row?.id ?? ''}::uuid`);
  return after?.status === 'sent';
}
