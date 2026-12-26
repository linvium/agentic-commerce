import 'reflect-metadata';
import { encodePublicId, type EventEnvelope } from '@commerce/contracts';
import { closeDatabase, configureDatabase, db, newId, runInScope, schema } from '@commerce/db';
import { startTestDatabase, type TestDatabase } from '@commerce/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { staffAlertsConsumer } from '../src/consumers/staff-alerts.js';

/** F25.9: an event staff can be told about waits for the notification router (AC-F25-13). */

const orgId = newId();
const envId = newId();
const scope = { kind: 'environment', organizationId: orgId, environmentId: envId } as const;
let database: TestDatabase;

const envelope = (change: Partial<EventEnvelope> = {}): EventEnvelope => ({
  id: newId(),
  type: 'order.created',
  schema_version: 1,
  occurred_at: '2026-12-26T10:00:00.000Z',
  organization_id: orgId,
  environment_id: envId,
  actor: { type: 'system', id: null },
  subject: { type: 'order', id: encodePublicId('ord', newId()) },
  sequence: 1,
  subject_sequence: 1,
  channel_id: null,
  data: { number: '1042' },
  changes: null,
  correlation_id: null,
  causation_id: null,
  is_test: false,
  ...change,
});
const handle = (event: EventEnvelope) => staffAlertsConsumer.handle(event, { attempt: 1, scope });
const signals = () => runInScope(scope, () => db.select().from(schema.staffAlertSignal));

beforeAll(async () => {
  database = await startTestDatabase();
  configureDatabase({ appUrl: database.appUrl, platformUrl: database.platformUrl });
  await runInScope({ kind: 'platform' }, () =>
    db.insert(schema.organization).values({
      id: orgId,
      name: 'Org',
      slug: 'staff-alerts-org',
      primary_email: 'o@example.com',
      default_region_code: 'eu-central',
      home_region_code: 'eu-central',
    }),
  );
  await runInScope({ kind: 'organization', organizationId: orgId }, async () => {
    const storeId = newId();
    await db.insert(schema.store).values({
      id: storeId,
      organization_id: orgId,
      name: 'Shop',
      slug: 'shop',
      default_region_code: 'eu-central',
    });
    await db.insert(schema.environment).values({
      id: envId,
      organization_id: orgId,
      store_id: storeId,
      name: 'Production',
      slug: 'production',
      type: 'production',
      region_code: 'eu-central',
      platform_version: '1.0.0',
    });
  });
});

afterAll(async () => {
  await closeDatabase().catch(() => undefined);
  await database.stop();
});

beforeEach(() => runInScope(scope, () => db.delete(schema.staffAlertSignal)));

describe('staff alerts consumer (F25 §8.6)', () => {
  it('keeps an event once, however often it is delivered', async () => {
    const channelId = newId();
    const userId = newId();
    const event = envelope({
      channel_id: encodePublicId('chn', channelId),
      actor: { type: 'user', id: encodePublicId('usr', userId) },
    });
    await handle(event);
    await handle(event);
    expect(await signals()).toMatchObject([
      {
        event_id: event.id,
        event_type: 'order.created',
        subject_id: event.subject.id,
        channel_id: channelId,
        actor_type: 'user',
        actor_id: userId,
        data: { number: '1042' },
        status: 'pending',
      },
    ]);
  });

  it('takes an event of a customer, an API key and of no channel', async () => {
    await handle(envelope({ actor: { type: 'customer', id: encodePublicId('cus', newId()) } }));
    await handle(envelope({ actor: { type: 'api_key', id: 'key_1' } }));
    expect(await signals()).toMatchObject([
      { actor_id: null, channel_id: null },
      { actor_id: null, channel_id: null },
    ]);
  });
});
