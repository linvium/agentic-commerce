import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { environmentId, tenantIsolation, timestamptz } from '../columns.js';
import { newId } from '../id.js';
import { userAccount } from './identity.js';
import { environment } from './tenancy.js';

// F05 §5.14, slice F05.13. A row exists only once a user changed an alert; a missing row means the
// catalog defaults (the catalog is code: packages/contracts/src/staff-alerts.ts).

export const STAFF_ALERT_DELIVERIES = ['immediate', 'hourly_digest', 'daily_digest'] as const;
export type StaffSlackTarget = { connection_id: string; channel?: string; user?: string };

export const staffNotificationPreference = pgTable(
  'staff_notification_preference',
  {
    environment_id: environmentId().references(() => environment.id, { onDelete: 'cascade' }),
    user_id: uuid('user_id')
      .notNull()
      .references(() => userAccount.id, { onDelete: 'cascade' }),
    alert_type: text('alert_type').notNull(),
    in_app: boolean('in_app').notNull(),
    email: boolean('email').notNull(),
    slack: boolean('slack').notNull().default(false),
    slack_target: jsonb('slack_target').$type<StaffSlackTarget>(),
    delivery: text('delivery', { enum: STAFF_ALERT_DELIVERIES }).notNull().default('immediate'),
    channel_ids: uuid('channel_ids').array(),
    config: jsonb('config')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    muted_until: timestamptz('muted_until'),
    updated_at: timestamptz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    tenantIsolation('environment'),
    primaryKey({ columns: [t.environment_id, t.user_id, t.alert_type] }),
    index('ix_snp_alert').on(t.environment_id, t.alert_type),
    check(
      'staff_notification_preference_delivery',
      sql`${t.delivery} in ('immediate', 'hourly_digest', 'daily_digest')`,
    ),
    check(
      'staff_notification_preference_slack_target',
      sql`not ${t.slack} or ${t.slack_target} is not null`,
    ),
  ],
);

// F25 §5.3, slice F25.9: the inbox. Differences from the spec, recorded in F25 §12.13: not
// partitioned (the idempotency key must be unique over the whole table), no organization-level
// rows and no Slack columns yet.

export const STAFF_NOTIFICATION_EMAIL_STATUSES = [
  'not_requested',
  'pending',
  'sent',
  'digest_pending',
  'digested',
  'failed',
  'suppressed',
] as const;
export type StaffNotificationLink = {
  /** Dashboard route below the environment, e.g. `/orders/ord_…`. */
  route: string;
  entity_type: string;
  entity_id: string;
};

export const staffNotification = pgTable(
  'staff_notification',
  {
    id: uuid('id').primaryKey().$defaultFn(newId),
    environment_id: environmentId().references(() => environment.id, { onDelete: 'cascade' }),
    recipient_user_id: uuid('recipient_user_id')
      .notNull()
      .references(() => userAccount.id, { onDelete: 'cascade' }),
    alert_type: text('alert_type').notNull(),
    severity: text('severity', { enum: ['info', 'warning', 'critical'] }).notNull(),
    title: text('title').notNull(),
    body: text('body'),
    params: jsonb('params').$type<Record<string, unknown>>().notNull().default({}),
    link: jsonb('link').$type<StaffNotificationLink>(),
    /** What caused it: the outbox event, or the subject of a scheduled alert. */
    source_event_id: uuid('source_event_id'),
    group_key: text('group_key'),
    occurrence_count: integer('occurrence_count').notNull().default(1),
    last_occurred_at: timestamptz('last_occurred_at').notNull().defaultNow(),
    /** False: the person turned the inbox off for this alert, the row only carries the email. */
    in_app: boolean('in_app').notNull().default(true),
    read_at: timestamptz('read_at'),
    archived_at: timestamptz('archived_at'),
    email_status: text('email_status', { enum: STAFF_NOTIFICATION_EMAIL_STATUSES })
      .notNull()
      .default('not_requested'),
    email_delivery: text('email_delivery', { enum: STAFF_ALERT_DELIVERIES })
      .notNull()
      .default('immediate'),
    email_attempts: integer('email_attempts').notNull().default(0),
    /** When the next attempt of a failed email is due. */
    email_next_at: timestamptz('email_next_at'),
    emailed_at: timestamptz('emailed_at'),
    expires_at: timestamptz('expires_at').notNull(),
    created_at: timestamptz('created_at').notNull().defaultNow(),
  },
  (t) => [
    tenantIsolation('environment'),
    uniqueIndex('uq_snt_event')
      .on(t.environment_id, t.recipient_user_id, t.source_event_id, t.alert_type)
      .where(sql`${t.source_event_id} is not null`),
    index('ix_snt_inbox').on(
      t.environment_id,
      t.recipient_user_id,
      sql`${t.last_occurred_at} desc`,
      sql`${t.id} desc`,
    ),
    index('ix_snt_unread')
      .on(t.environment_id, t.recipient_user_id, t.group_key)
      .where(sql`${t.read_at} is null and ${t.archived_at} is null`),
    index('ix_snt_email')
      .on(t.environment_id, t.email_status)
      .where(sql`${t.email_status} in ('pending', 'digest_pending')`),
    index('ix_snt_expiry').on(t.expires_at),
    check('staff_notification_severity', sql`${t.severity} in ('info', 'warning', 'critical')`),
    check(
      'staff_notification_email_status',
      sql`${t.email_status} in ('not_requested', 'pending', 'sent', 'digest_pending', 'digested', 'failed', 'suppressed')`,
    ),
    check('staff_notification_occurrences', sql`${t.occurrence_count} >= 1`),
  ],
);
export type StaffNotificationRow = typeof staffNotification.$inferSelect;

/**
 * The queue between the worker's consumer and the API: each event an alert listens to, once per
 * event id. The API job `staff_alerts.route` turns it into notifications (it holds the members,
 * their permissions and the message catalogs).
 */
export const staffAlertSignal = pgTable(
  'staff_alert_signal',
  {
    environment_id: environmentId().references(() => environment.id, { onDelete: 'cascade' }),
    /** The outbox event id. */
    event_id: uuid('event_id').notNull(),
    event_type: text('event_type').notNull(),
    subject_id: text('subject_id'),
    channel_id: uuid('channel_id'),
    actor_type: text('actor_type').notNull(),
    actor_id: uuid('actor_id'),
    data: jsonb('data').$type<Record<string, unknown>>().notNull().default({}),
    occurred_at: timestamptz('occurred_at').notNull(),
    status: text('status', { enum: ['pending', 'done', 'failed'] })
      .notNull()
      .default('pending'),
    attempts: integer('attempts').notNull().default(0),
    last_error: text('last_error'),
    created_at: timestamptz('created_at').notNull().defaultNow(),
  },
  (t) => [
    tenantIsolation('environment'),
    primaryKey({ columns: [t.environment_id, t.event_id] }),
    index('ix_staff_alert_signal_pending')
      .on(t.created_at)
      .where(sql`${t.status} = 'pending'`),
    check('staff_alert_signal_status', sql`${t.status} in ('pending', 'done', 'failed')`),
  ],
);
export type StaffAlertSignalRow = typeof staffAlertSignal.$inferSelect;
