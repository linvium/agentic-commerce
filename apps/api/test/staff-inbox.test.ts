import 'reflect-metadata';
import { InMemoryMailer } from '@commerce/auth';
import { encodePublicId, type EffectivePreference } from '@commerce/contracts';
import { closeDatabase, configureDatabase, db, newId, runInScope, schema, sql } from '@commerce/db';
import { startTestDatabase, type TestDatabase } from '@commerce/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { StaffMember } from '../src/automations/notification-ports.js';
import type { OperationContext } from '../src/gateway/handlers.js';
import { createCursorCodec } from '../src/lists/index.js';
import { lastDigestTime } from '../src/staff-notifications/email.js';
import { inboxHandlers } from '../src/staff-notifications/inbox.handlers.js';
import { resolveStaffNotifications, type WaitingOrder } from '../src/staff-notifications/ports.js';
import { staffAlertsSweep, staffAlertsTick } from '../src/staff-notifications/router.js';

// F25.9: the notification router and the inbox (AC-F25-11..14, BR-F25-24..29).

const orgId = newId();
const env = { id: newId(), organizationId: orgId, storeId: newId(), kind: 'production' };
const shopA = newId();
const shopB = newId();
let database: TestDatabase;
let owner: string;
let packer: string;

const scope = { kind: 'environment', organizationId: orgId, environmentId: env.id } as const;
const inEnvironment = <T>(fn: () => Promise<T>) => runInScope(scope, fn);

let now: Date;
let members: StaffMember[];
let preferences: Map<string, Map<string, EffectivePreference>>;
let waiting: WaitingOrder[];
let average: string | null;
let merchantMails: Set<string>;
let mailer: InMemoryMailer;

const deps = (options: { mailer?: boolean } = {}) =>
  resolveStaffNotifications({
    now: () => now,
    members: {
      members: () => Promise.resolve(members),
      preferences: (type) => Promise.resolve(preferences.get(type) ?? new Map()),
    },
    orders: {
      order: () => Promise.resolve({ number: '1042', channelId: shopA }),
      isFirstOrder: () => Promise.resolve(false),
      averageTotal: () => Promise.resolve(average),
      waiting: (hours) => Promise.resolve(waiting.filter((order) => order.hours >= hours)),
    },
    merchantMail: { mails: (type) => Promise.resolve(merchantMails.has(type)) },
    mailer: options.mailer === false ? null : mailer,
    dashboardBaseUrl: 'https://dashboard.test/',
  });
const tick = (options?: { mailer?: boolean }) => staffAlertsTick(deps(options));

const prefer = (type: string, userId: string, change: Partial<EffectivePreference>) => {
  const rows = preferences.get(type) ?? new Map<string, EffectivePreference>();
  rows.set(userId, {
    in_app: true,
    email: false,
    slack: false,
    slack_target: null,
    delivery: 'immediate',
    channel_ids: null,
    config: {},
    muted_until: null,
    ...change,
  });
  preferences.set(type, rows);
};

/** What the worker's consumer stores for one event. */
async function signal(
  type: string,
  data: Record<string, unknown>,
  options: {
    id?: string;
    channelId?: string | null;
    actor?: { type: string; id: string | null };
  } = {},
) {
  const id = options.id ?? newId();
  await inEnvironment(() =>
    db
      .insert(schema.staffAlertSignal)
      .values({
        event_id: id,
        event_type: type,
        channel_id: options.channelId ?? null,
        actor_type: options.actor?.type ?? 'system',
        actor_id: options.actor?.id ?? null,
        data,
        occurred_at: now,
      })
      .onConflictDoNothing(),
  );
  return id;
}

const order = (total = '45.00', number = '1042') => ({
  id: encodePublicId('ord', newId()),
  number,
  currency: 'BAM',
  totals: { total: { net: total, gross: total, tax: '0.00' } },
});
const low = (sku: string) => ({
  variant_id: encodePublicId('var', newId()),
  sku,
  warehouse_id: 'wh_1',
  sellable: 2,
  reorder_point: 5,
});

const inbox = inboxHandlers();
const cursors = createCursorCodec('test-secret-test-secret-test-secret');
const as = (userId: string) =>
  ({
    environment: env,
    principal: { actor: { type: 'user', id: userId }, permissions: new Set() },
    cursors,
  }) as unknown as OperationContext;
type State = 'all' | 'unread' | 'read' | 'archived';
const listed = async (userId: string, state: State = 'all') =>
  (await inEnvironment(async () => inbox.list({ state, first: 30 }, as(userId)))).items;
const count = (userId: string) => inEnvironment(async () => inbox.countUnread({}, as(userId)));

const user = async (email: string, language: string, timezone: string) => {
  const id = newId();
  await runInScope({ kind: 'platform' }, () =>
    db.insert(schema.userAccount).values({
      id,
      email,
      status: 'active',
      dashboard_language: language,
      timezone,
    }),
  );
  await runInScope({ kind: 'organization', organizationId: orgId }, () =>
    db.insert(schema.organizationMember).values({
      organization_id: orgId,
      user_account_id: id,
      status: 'active',
      source: 'invitation',
    }),
  );
  return id;
};

beforeAll(async () => {
  database = await startTestDatabase();
  configureDatabase({ appUrl: database.appUrl, platformUrl: database.platformUrl });
  await runInScope({ kind: 'platform' }, () =>
    db.insert(schema.organization).values({
      id: orgId,
      name: 'Org',
      slug: 'acme',
      primary_email: 'o@example.com',
      default_region_code: 'eu-central',
      home_region_code: 'eu-central',
    }),
  );
  await runInScope({ kind: 'organization', organizationId: orgId }, async () => {
    await db.insert(schema.store).values({
      id: env.storeId,
      organization_id: orgId,
      name: 'Acme Sport',
      slug: 'sport',
      default_region_code: 'eu-central',
    });
    await db.insert(schema.environment).values({
      id: env.id,
      organization_id: orgId,
      store_id: env.storeId,
      name: 'Production',
      slug: 'production',
      type: 'production',
      region_code: 'eu-central',
      platform_version: '1.0.0',
      status: 'active',
    });
  });
  owner = await user('owner@example.com', 'en', 'Europe/Sarajevo');
  packer = await user('packer@example.com', 'en', 'Europe/Sarajevo');
});

afterAll(async () => {
  await closeDatabase().catch(() => undefined);
  await database.stop();
});

beforeEach(async () => {
  now = new Date();
  members = [
    {
      userId: owner,
      email: 'owner@example.com',
      locale: 'en',
      permissions: new Set(['orders:read', 'orders:fulfill', 'payments:read', 'inventory:read']),
      channelIds: null,
      roleIds: [],
    },
    {
      userId: packer,
      email: 'packer@example.com',
      locale: 'en',
      permissions: new Set(['orders:read']),
      channelIds: [shopB],
      roleIds: [],
    },
  ];
  preferences = new Map();
  waiting = [];
  average = null;
  merchantMails = new Set();
  mailer = new InMemoryMailer();
  await inEnvironment(async () => {
    await db.execute(sql`delete from staff_notification`);
    await db.execute(sql`delete from staff_alert_signal`);
  });
});

describe('the notification router (F25 §8.6)', () => {
  it('tells everyone who may see the order, in their own channels only (AC-F25-11, BR-F25-26)', async () => {
    const placed = order('129.90');
    await signal('order.created', placed, { channelId: shopA });
    await tick();
    const [item, ...rest] = await listed(owner);
    expect(rest).toEqual([]);
    expect(item).toMatchObject({
      alert_type: 'order.new',
      severity: 'info',
      title: 'New order #1042',
      link: { route: `/orders/${placed.id}`, entity_type: 'order' },
      occurrence_count: 1,
      read_at: null,
    });
    expect(item?.body).toContain('129.90');
    expect(await listed(packer)).toEqual([]);
    expect(await count(owner)).toMatchObject({ count: 1, by_severity: { info: 1, critical: 0 } });
  });

  it('opens a critical notification for a disputed payment (AC-F25-11)', async () => {
    await signal('payment.transaction.chargeback', {
      order_id: encodePublicId('ord', newId()),
      currency: 'BAM',
      event: { amount: '45.00', currency: 'BAM' },
    });
    await tick();
    expect(await count(owner)).toMatchObject({
      count: 1,
      by_severity: { critical: 1 },
      latest: { alert_type: 'payment.dispute_opened', severity: 'critical' },
    });
  });

  it('writes one notification for an event delivered twice (AC-F25-13)', async () => {
    const placed = order();
    const id = await signal('order.created', placed, { channelId: shopA });
    await tick();
    await signal('order.created', placed, { id, channelId: shopA });
    await tick();
    // Also after the queue forgot the event.
    await inEnvironment(() => db.execute(sql`delete from staff_alert_signal`));
    await signal('order.created', placed, { id, channelId: shopA });
    await tick();
    expect(await listed(owner)).toHaveLength(1);
  });

  it('counts repeated low stock on one notification and emails it once (AC-F25-12)', async () => {
    prefer('stock.low', owner, { email: true });
    for (let i = 0; i < 30; i += 1) await signal('stock.low', low(`SKU-${String(i % 10)}`));
    await tick();
    const [item, ...rest] = await listed(owner);
    expect(rest).toEqual([]);
    expect(item).toMatchObject({ occurrence_count: 30, title: '30 items are low on stock' });
    expect(mailer.sent).toHaveLength(1);
    // Read, then another one within the window: a new notification, no second email.
    await inEnvironment(async () => inbox.markRead({ all: true }, as(owner)));
    await signal('stock.low', low('SKU-X'));
    await tick();
    expect(await listed(owner, 'unread')).toMatchObject([{ title: 'Low stock: SKU-X' }]);
    expect(mailer.sent).toHaveLength(1);
  });

  it('counts what comes after a hundred of one type in an hour on the last one', async () => {
    for (let i = 0; i < 103; i += 1) {
      await signal('order.created', order('45.00', String(5000 + i)), { channelId: shopA });
    }
    await tick();
    await tick();
    expect((await count(owner)).count).toBe(100);
    const counted = (await listed(owner)).filter((item) => item.occurrence_count > 1);
    expect(counted).toMatchObject([{ occurrence_count: 4 }]);
  });

  it('counts an item that is sold out in two channels once', async () => {
    const variant = { variant_id: encodePublicId('var', newId()), sku: 'WHEY' };
    await signal('variant.out_of_stock', variant, { channelId: shopA });
    await signal('variant.out_of_stock', variant, { channelId: shopB });
    await tick();
    expect(await listed(owner)).toMatchObject([{ title: 'Sold out: WHEY', occurrence_count: 2 }]);
  });

  it('measures a large order against the usual one, or the own threshold', async () => {
    average = '50.00';
    prefer('order.new', owner, { in_app: false });
    await signal('order.created', order('249.99'), { channelId: shopA });
    await tick();
    expect(await listed(owner)).toEqual([]);
    await signal('order.created', order('250.00', '1043'), { channelId: shopA });
    await tick();
    expect(await listed(owner)).toMatchObject([{ title: 'Large order #1043' }]);
    prefer('order.high_value', owner, { config: { min_total: '1000' } });
    await signal('order.created', order('999.00'), { channelId: shopA });
    await tick();
    expect(await listed(owner)).toHaveLength(1);
  });

  it('does not tell people what they did themselves', async () => {
    const actor = { type: 'user', id: owner };
    await signal('order.created', order(), { channelId: shopA, actor });
    await tick();
    expect(await listed(owner)).toEqual([]);
  });

  it('tells about a gift card only from the amount the person set', async () => {
    const issued = { id: encodePublicId('gft', newId()), code_last4: 'AB12' };
    const issue = (amount: string) =>
      signal('gift_card.issued', { ...issued, initial_balance: amount, currency: 'BAM' });
    members = members.map((member) => ({ ...member, permissions: new Set(['gift_cards:read']) }));
    await issue('500.00');
    await tick();
    expect(await listed(owner)).toEqual([]);
    prefer('gift_card.large_issue', owner, { config: { min_amount: '200' } });
    await issue('199.99');
    await issue('200.00');
    await tick();
    expect(await listed(owner)).toHaveLength(1);
  });

  it('leaves out cancellations by staff, payments of a checkout and rule runs nobody waits for', async () => {
    await signal('order.cancelled', order(), { actor: { type: 'user', id: null } });
    await signal('payment.transaction.failed', { order_id: null, currency: 'BAM' });
    await signal('channel_price_rule.run_completed', {
      run: { trigger: 'source_price_changed', status: 'completed', rule_id: 'cpr_1' },
    });
    await tick();
    expect(await listed(owner)).toEqual([]);
    await signal('order.cancelled', order(), { actor: { type: 'customer', id: null } });
    await tick();
    expect(await listed(owner)).toMatchObject([{ alert_type: 'order.cancelled_by_customer' }]);
  });

  it('keeps the others of a batch when one event cannot be read, and gives up after five tries', async () => {
    const bad = await signal('order.created', {
      ...order(),
      totals: { total: { gross: '1' } },
      currency: 'not a currency',
    });
    await signal('order.created', order('45.00', '1050'), { channelId: shopA });
    for (let i = 0; i < 5; i += 1) await tick();
    expect(await listed(owner)).toMatchObject([{ title: 'New order #1050' }]);
    const rows = await inEnvironment(() =>
      db
        .select()
        .from(schema.staffAlertSignal)
        .where(sql`${schema.staffAlertSignal.event_id} = ${bad}::uuid`),
    );
    expect(rows).toMatchObject([{ status: 'failed', attempts: 5 }]);
  });

  it('reports an order left unpacked once, after the hours each person chose', async () => {
    waiting = [{ id: newId(), number: '1042', channelId: shopA, hours: 30 }];
    await staffAlertsSweep(deps());
    expect(await listed(owner)).toEqual([]);
    prefer('order.awaiting_fulfillment_overdue', owner, { config: { hours: 24 } });
    await staffAlertsSweep(deps());
    await staffAlertsSweep(deps());
    expect(await listed(owner)).toMatchObject([
      { title: 'Order #1042 is still waiting to be packed', body: 'Waiting for 30 hours' },
    ]);
  });

  it('deletes notifications past their retention (BR-F25-29)', async () => {
    await signal('order.created', order(), { channelId: shopA });
    await tick();
    now = new Date(now.getTime() + 91 * 86_400_000);
    await staffAlertsSweep(deps());
    const left = await inEnvironment(() => db.select().from(schema.staffNotification));
    expect(left).toEqual([]);
  });
});

describe('emails of staff alerts (F25 §8.6.2)', () => {
  it('collects a daily digest and sends it at 08:00 where the person is (AC-F25-14)', async () => {
    prefer('order.new', owner, { email: true, delivery: 'daily_digest' });
    now = new Date('2026-12-26T12:00:00Z');
    for (let i = 0; i < 12; i += 1) {
      await signal('order.created', order('45.00', String(2000 + i)), { channelId: shopA });
    }
    await tick();
    now = new Date('2026-12-27T06:59:00Z');
    await tick();
    expect(mailer.sent).toEqual([]);
    now = new Date('2026-12-27T07:00:00Z');
    await tick();
    await tick();
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]).toMatchObject({
      template: 'staff_alert_digest',
      to: 'owner@example.com',
      params: {
        store_name: 'Acme Sport',
        count: '12',
        open_url: 'https://dashboard.test/acme/sport/production',
      },
    });
    expect(mailer.sent[0]?.params['items']?.split('\n')).toHaveLength(12);
  });

  it('knows the last 08:00 of a time zone', () => {
    expect(lastDigestTime(new Date('2026-07-01T05:59:00Z'), 'Europe/Sarajevo')).toEqual(
      new Date('2026-06-30T06:00:00Z'),
    );
    expect(lastDigestTime(new Date('2026-07-01T06:00:00Z'), 'Europe/Sarajevo')).toEqual(
      new Date('2026-07-01T06:00:00Z'),
    );
    expect(lastDigestTime(new Date('2026-07-01T09:30:00Z'), 'not/a-zone')).toEqual(
      new Date('2026-07-01T08:00:00Z'),
    );
  });

  it('leaves alerts to F19 when it mails them, and to nobody without a mailer', async () => {
    prefer('order.new', owner, { email: true });
    merchantMails.add('order.new');
    await signal('order.created', order(), { channelId: shopA });
    await tick();
    merchantMails.clear();
    await signal('order.created', order(), { channelId: shopA });
    await tick({ mailer: false });
    expect(mailer.sent).toEqual([]);
    const placed = order();
    await signal('order.created', placed, { channelId: shopA });
    await tick();
    expect(mailer.sent).toMatchObject([
      {
        template: 'staff_alert',
        params: { open_url: `https://dashboard.test/acme/sport/production/orders/${placed.id}` },
      },
    ]);
  });

  it('emails without the inbox when that is what the person chose', async () => {
    prefer('order.new', owner, { in_app: false, email: true });
    await signal('order.created', order(), { channelId: shopA });
    await tick();
    expect(mailer.sent).toHaveLength(1);
    expect(await listed(owner)).toEqual([]);
    expect(await count(owner)).toMatchObject({ count: 0, latest: null });
  });

  it('tries a failed email again after 1 minute, 10 minutes and 1 hour (BR-F25-27)', async () => {
    prefer('order.new', owner, { email: true });
    let tries = 0;
    mailer.send = () => {
      tries += 1;
      return Promise.reject(new Error('down'));
    };
    await signal('order.created', order(), { channelId: shopA });
    await tick();
    await tick();
    expect(tries).toBe(1);
    for (const minutes of [1, 10, 60, 600]) {
      now = new Date(now.getTime() + minutes * 60_000);
      await tick();
    }
    expect(tries).toBe(4);
    const rows = await inEnvironment(() => db.select().from(schema.staffNotification));
    expect(rows).toMatchObject([{ email_status: 'failed' }]);
  });
});

describe('the inbox (F25 §9.4)', () => {
  const place = async (numbers: string[]) => {
    for (const number of numbers) {
      now = new Date(now.getTime() + 1000);
      await signal('order.created', order('45.00', number), { channelId: shopA });
      await tick();
    }
  };

  it('moves between unread, read and archived, for its owner only', async () => {
    await place(['1', '2', '3']);
    const items = await listed(owner);
    expect(items.map((item) => item.title)).toEqual([
      'New order #3',
      'New order #2',
      'New order #1',
    ]);
    const ids = [items[0]?.id ?? ''];
    const run = (fn: () => unknown) => inEnvironment(() => Promise.resolve().then(fn));
    expect(await run(() => inbox.markRead({ ids }, as(packer)))).toEqual({ updated: 0 });
    expect(await run(() => inbox.markRead({ ids }, as(owner)))).toEqual({ updated: 1 });
    expect(await listed(owner, 'unread')).toHaveLength(2);
    expect(await listed(owner, 'read')).toHaveLength(1);
    await run(() => inbox.markUnread({ ids }, as(owner)));
    expect(await listed(owner, 'unread')).toHaveLength(3);
    // Everything up to what the person saw: one that arrived meanwhile stays unread.
    const before = items[1]?.last_occurred_at ?? '';
    expect(await run(() => inbox.markRead({ all: true, before }, as(owner)))).toEqual({
      updated: 2,
    });
    expect(await run(() => inbox.archive({ all_read: true }, as(owner)))).toEqual({ updated: 2 });
    expect(await listed(owner)).toHaveLength(1);
    const archived = await listed(owner, 'archived');
    expect(archived).toHaveLength(2);
    await run(() => inbox.unarchive({ ids: [archived[0]?.id ?? ''] }, as(owner)));
    expect(await listed(owner, 'read')).toHaveLength(1);
  });

  it('pages, the latest first', async () => {
    await place(['1', '2', '3']);
    const page = (after?: string) =>
      inEnvironment(async () =>
        inbox.list({ state: 'all', first: 2, ...(after ? { after } : {}) }, as(owner)),
      );
    const first = await page();
    expect(first.page_info.has_next_page).toBe(true);
    const second = await page(first.page_info.end_cursor ?? '');
    expect([...first.items, ...second.items].map((item) => item.title)).toEqual([
      'New order #3',
      'New order #2',
      'New order #1',
    ]);
    expect(second.page_info.has_next_page).toBe(false);
  });

  it('refuses a call without ids, a malformed id and an API key', async () => {
    const code = (fn: () => unknown) =>
      inEnvironment(() => Promise.resolve().then(fn)).then(
        () => null,
        (error: unknown) => (error as { items: { code: string }[] }).items[0]?.code,
      );
    expect(await code(() => inbox.markRead({}, as(owner)))).toBe('REQUIRED');
    expect(await code(() => inbox.archive({ ids: ['nope'] }, as(owner)))).toBe('INVALID_REFERENCE');
    const key = {
      ...as(owner),
      principal: { actor: { type: 'api_key', id: newId() }, permissions: new Set() },
    } as unknown as OperationContext;
    expect(await code(() => inbox.countUnread({}, key))).toBe('PERMISSION_DENIED');
  });
});
