import { ALERT_SOURCES, decodePublicId, type EventEnvelope } from '@commerce/contracts';
import { db, runInScope, sql, type Scope } from '@commerce/db';
import type { ConsumerDefinition } from '@commerce/events';

/**
 * F25.9 §8.6: an event a staff alert listens to is stored as a `staff_alert_signal` (once per
 * event id); the API job `staff_alerts.route` decides who is told and writes the notifications.
 */
async function storeSignal(envelope: EventEnvelope, scope: Scope): Promise<void> {
  if (scope.kind !== 'environment') return;
  const channel = envelope.channel_id;
  const channelId = channel?.startsWith('chn_')
    ? (decodePublicId('chn', channel) ?? null)
    : (channel ?? null);
  const { type: actorType, id } = envelope.actor;
  const actorId = id?.startsWith('usr_') ? (decodePublicId('usr', id) ?? null) : id;
  await runInScope(scope, () =>
    db.execute(sql`
      insert into staff_alert_signal
        (environment_id, event_id, event_type, subject_id, channel_id, actor_type, actor_id, data, occurred_at)
      values (${scope.environmentId}::uuid, ${envelope.id}::uuid, ${envelope.type},
        ${envelope.subject.id}, ${channelId}::uuid, ${actorType},
        ${actorType === 'user' ? actorId : null}::uuid,
        ${JSON.stringify(envelope.data ?? {})}::jsonb, ${envelope.occurred_at}::timestamptz)
      on conflict (environment_id, event_id) do nothing`),
  );
}

export const staffAlertsConsumer: ConsumerDefinition = {
  key: 'staff_alerts',
  types: Object.keys(ALERT_SOURCES),
  async handle(envelope, { scope }) {
    await storeSignal(envelope, scope);
  },
};
