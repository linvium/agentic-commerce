import { randomUUID } from 'node:crypto';
import type { PlatformMailer } from '@commerce/auth';
import { ApiError, MAINTENANCE_MAX_DAYS } from '@commerce/contracts';
import { afterCommit, db, runCrossEnv, runInScope, schema, sql } from '@commerce/db';
import { emitOrganizationEvent } from '@commerce/events';
import type { AuditWriter } from '../audit/ports.js';
import type { RequestMeta } from './ports.js';
import {
  environmentAuditSnapshot,
  environmentEventSnapshot,
  type EnvironmentRow,
} from './present.js';
import { eventActorOf } from './service.js';

// Maintenance mode (F02 BR-F02-57): the merchant closes the shop for a while. What it closes is in
// gateway/environment-status.ts; what waits meanwhile asks the status of the environment itself
// (webhook dispatch, automations, promotion schedules, abandonment).

export const MAINTENANCE_JOB = 'environments.maintenance';

const HOUR_MS = 60 * 60 * 1000;
/** Manual maintenance ends by itself this long after it was last saved. */
const AUTO_END_MS = 72 * HOUR_MS;
const REMIND_BEFORE_MS = HOUR_MS;

const environments = schema.environment;

/** The row, locked until the transaction ends: two people never open and close at the same time. */
export async function lockEnvironment(id: string): Promise<EnvironmentRow | undefined> {
  const [row] = await db
    .select()
    .from(environments)
    .where(sql`${environments.id} = ${id}::uuid and ${environments.status} <> 'deleted'`)
    .for('update');
  return row;
}

type EndReason = 'manual' | 'expired';

async function record(
  audit: AuditWriter,
  before: EnvironmentRow,
  after: EnvironmentRow,
  meta: RequestMeta,
  event: {
    type: 'environment.maintenance_started' | 'environment.maintenance_ended';
    reason: string;
  },
): Promise<void> {
  const announce = (type: string, data: Record<string, unknown>) =>
    emitOrganizationEvent({
      type,
      subject: { id: after.id },
      data: { ...environmentEventSnapshot(after), ...data },
      actor: { type: eventActorOf(meta.actor.type), id: meta.actor.id },
      actorVia: meta.via,
      correlationId: meta.requestId,
    });
  if (before.status !== after.status) {
    await announce('environment.status_changed', {
      from: before.status,
      to: after.status,
      reason: after.status_reason,
    });
  }
  await announce(event.type, {
    message: after.maintenance_message,
    expected_end_at: after.maintenance_expected_end_at?.toISOString() ?? null,
    reason: event.reason,
  });
  await audit.write({
    operation: 'environment.set_maintenance',
    action: 'update',
    organizationId: after.organization_id,
    storeId: after.store_id,
    environmentId: after.id,
    resource: { type: 'environment', id: after.id, display: after.name },
    actor: meta.actor,
    before: environmentAuditSnapshot(before),
    after: environmentAuditSnapshot(after),
    requestId: meta.requestId,
    ip: meta.ip ?? null,
    userAgent: meta.userAgent ?? null,
    via: meta.via,
  });
}

/** Closes a locked environment, or replaces the message and the expected end of a closed one. */
export async function startMaintenance(
  audit: AuditWriter,
  before: EnvironmentRow,
  input: { message: string | null; expectedEndAt: Date | null },
  meta: RequestMeta,
  now: Date,
): Promise<EnvironmentRow> {
  const closed = before.status === 'maintenance' && before.status_reason === 'manual';
  if (before.status !== 'active' && !closed) {
    throw new ApiError({
      code: 'STATE_TRANSITION',
      details: { from: before.status, to: 'maintenance', reason: before.status_reason },
    });
  }
  const end = input.expectedEndAt;
  if (end && end <= now) {
    throw new ApiError({
      code: 'INVALID',
      field: 'expected_end_at',
      details: { reason: 'in_the_past' },
    });
  }
  if (end && end.getTime() > now.getTime() + MAINTENANCE_MAX_DAYS * 24 * HOUR_MS) {
    throw new ApiError({
      code: 'INVALID',
      field: 'expected_end_at',
      details: { reason: 'too_far', max_days: MAINTENANCE_MAX_DAYS },
    });
  }
  const [after] = await db
    .update(environments)
    .set({
      status: 'maintenance',
      status_reason: 'manual',
      ...(closed ? {} : { status_changed_at: now, maintenance_started_at: now }),
      maintenance_message: input.message,
      maintenance_expected_end_at: end,
      maintenance_auto_ends_at: new Date(
        Math.max(now.getTime() + AUTO_END_MS, end?.getTime() ?? 0),
      ),
      maintenance_reminded_at: null,
      version: sql`${environments.version} + 1`,
      updated_by_type: meta.actor.type,
      updated_by_id: meta.actor.id,
    })
    .where(sql`${environments.id} = ${before.id}::uuid`)
    .returning();
  if (!after) throw new ApiError({ code: 'NOT_FOUND' });
  await record(audit, before, after, meta, {
    type: 'environment.maintenance_started',
    reason: 'manual',
  });
  return after;
}

/** Opens a locked environment. An active one stays as it is. */
export async function endMaintenance(
  audit: AuditWriter,
  before: EnvironmentRow,
  meta: RequestMeta,
  now: Date,
  reason: EndReason = 'manual',
): Promise<EnvironmentRow> {
  if (before.status === 'active') return before;
  if (before.status !== 'maintenance' || before.status_reason !== 'manual') {
    throw new ApiError({
      code: 'STATE_TRANSITION',
      details: { from: before.status, to: 'active', reason: before.status_reason },
    });
  }
  const [after] = await db
    .update(environments)
    .set({
      status: 'active',
      status_reason: 'none',
      status_changed_at: now,
      maintenance_message: null,
      maintenance_started_at: null,
      maintenance_expected_end_at: null,
      maintenance_auto_ends_at: null,
      maintenance_reminded_at: null,
      version: sql`${environments.version} + 1`,
      updated_by_type: meta.actor.type,
      updated_by_id: meta.actor.id,
    })
    .where(sql`${environments.id} = ${before.id}::uuid`)
    .returning();
  if (!after) throw new ApiError({ code: 'NOT_FOUND' });
  await record(audit, before, after, meta, { type: 'environment.maintenance_ended', reason });
  return after;
}

export type MaintenanceSweeperDeps = {
  audit: AuditWriter;
  mailer?: PlatformMailer | undefined;
  dashboardBaseUrl: string;
  now?: () => Date;
};

type Recipient = { email: string; dashboard_language: string };

/** The owners of the organization in scope and the person who last saved the maintenance. */
async function recipients(row: EnvironmentRow): Promise<Recipient[]> {
  const saver = row.updated_by_type === 'user' ? row.updated_by_id : null;
  const found = await db.execute<Recipient>(sql`
    select distinct u.email, u.dashboard_language
      from organization_member m
      join user_account u on u.id = m.user_account_id
     where m.organization_id = ${row.organization_id}::uuid and m.status = 'active'
       and (u.id = ${saver}::uuid
            or exists (select 1 from role_assignment a join role r on r.id = a.role_id
                        where a.member_id = m.id and r.key = 'owner'))`);
  return found.rows;
}

/** The job `environments.maintenance`: the email before the automatic end, then the end itself. */
export function maintenanceSweeper(deps: MaintenanceSweeperDeps) {
  const now = deps.now ?? (() => new Date());

  async function remind(row: EnvironmentRow, at: Date): Promise<void> {
    await db
      .update(environments)
      .set({ maintenance_reminded_at: at })
      .where(sql`${environments.id} = ${row.id}::uuid`);
    const mailer = deps.mailer;
    if (!mailer || !row.maintenance_auto_ends_at) return;
    const place = await db.execute<{ name: string; org: string; store: string }>(sql`
      select s.name, o.slug as org, s.slug as store
        from store s join organization o on o.id = s.organization_id
       where s.id = ${row.store_id}::uuid`);
    const store = place.rows[0];
    if (!store) return;
    const base = deps.dashboardBaseUrl.replace(/\/$/, '');
    const params = {
      store_name: store.name,
      ends_at: row.maintenance_auto_ends_at.toISOString(),
      open_url: `${base}/${store.org}/${store.store}/${row.slug}/settings/maintenance`,
    };
    for (const person of await recipients(row)) {
      // After the commit, so a rollback never leaves a mail behind (TN-10).
      afterCommit(() =>
        mailer.send({
          template: 'maintenance_ending',
          to: person.email,
          locale: person.dashboard_language,
          params,
        }),
      );
    }
  }

  return {
    /** Returns how many environments it opened. */
    async tick(): Promise<number> {
      const at = now();
      const soon = new Date(at.getTime() + REMIND_BEFORE_MS);
      const due = await runCrossEnv('environment_maintenance', () =>
        db.execute<{ id: string; organization_id: string }>(sql`
          select id, organization_id from environment
           where maintenance_auto_ends_at <= ${at}
              or (maintenance_auto_ends_at <= ${soon} and maintenance_reminded_at is null)
           order by maintenance_auto_ends_at limit 500`),
      );
      let opened = 0;
      const failures: unknown[] = [];
      const visit = ({ id, organization_id: organizationId }: (typeof due.rows)[number]) =>
        runInScope({ kind: 'organization', organizationId }, async () => {
          // It may have been opened or extended since the list was read.
          const row = await lockEnvironment(id);
          const end = row?.maintenance_auto_ends_at;
          if (!row || !end || row.status !== 'maintenance') return 0;
          if (end <= at) {
            const meta = { actor: { type: 'system' as const, id: null }, requestId: randomUUID() };
            await endMaintenance(deps.audit, row, meta, at, 'expired');
            return 1;
          }
          if (end <= soon && row.maintenance_reminded_at === null) await remind(row, at);
          return 0;
        });
      for (const row of due.rows) {
        // One that fails must not keep the others closed.
        try {
          opened += await visit(row);
        } catch (error) {
          failures.push(error);
        }
      }
      if (failures.length > 0) throw new AggregateError(failures, 'ending maintenance failed');
      return opened;
    },
  };
}
