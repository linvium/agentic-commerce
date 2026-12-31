import 'reflect-metadata';
import { createAuthRuntime, InMemoryDomainEvents, InMemoryMailer } from '@commerce/auth';
import {
  decodePublicId,
  encodePublicId,
  type ErrorBody,
  type SwitchTargets,
} from '@commerce/contracts';
import { closeDatabase, configureDatabase, db, newId, runInScope, schema, sql } from '@commerce/db';
import { startTestDatabase, type TestDatabase } from '@commerce/db/testing';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { generateToken, hashToken, type EnvironmentKeyKind } from '../src/api-keys/token.js';
import { createApp } from '../src/app.js';
import { DatabaseAuditWriter, verifyChain, type ChainRow } from '../src/audit/index.js';
import { DEVELOPMENT_API_KEY_PEPPER } from '../src/config.js';
import { DatabaseEnvironmentResolver, maintenanceSweeper } from '../src/environments/index.js';
import { createOwnedOrganization, seedDemoTenant, seedDevUser } from '../src/seed/dev-seed.js';

/** F02.14, BR-F02-57: closing the shop, who still gets in, and the end that comes by itself. */

const PLATFORM = 'example.test';
const HOST = `api.${PLATFORM}`;
const ORIGIN = 'https://app.example.test';
const PASSWORD = 'violet-anchor-mosaic-7142';
const HOUR = 3_600_000;

type Json = Record<string, unknown>;
type Session = { cookie: string; csrf: string };
type Maintenance = {
  message: string | null;
  started_at: string;
  expected_end_at: string | null;
  auto_ends_at: string;
};

let database: TestDatabase;
let app: NestFastifyApplication;
let organizationId: string;
let storeId: string;
let production: { id: string; uuid: string; host: string };
let sandbox: { id: string; uuid: string; host: string };
let owner: Session;
let developer: Session;
let orderManager: Session;
const users: Record<string, string> = {};
const mailer = new InMemoryMailer();
const sweepMail = new InMemoryMailer();
let clock = new Date();
const sweeper = maintenanceSweeper({
  audit: new DatabaseAuditWriter(),
  mailer: sweepMail,
  dashboardBaseUrl: `${ORIGIN}/`,
  now: () => clock,
});

const inOrganization = <T>(fn: () => Promise<T>) =>
  runInScope({ kind: 'organization', organizationId }, fn);

async function signIn(email: string): Promise<Session> {
  const response = await app.inject({
    method: 'POST',
    url: '/org/api/auth/sign-in-password',
    headers: { host: HOST },
    payload: { email, password: PASSWORD },
  });
  expect(response.statusCode).toBe(200);
  const cookies = [response.headers['set-cookie'] ?? []]
    .flat()
    .map((line) => line.split(';')[0] ?? '');
  return { cookie: cookies.join('; '), csrf: response.json<{ csrf_token: string }>().csrf_token };
}

async function call(
  session: Session,
  method: 'GET' | 'POST' | 'PATCH',
  url: string,
  headers: Record<string, string>,
  body?: Json,
) {
  const response = await app.inject({
    method,
    url,
    headers: {
      host: HOST,
      cookie: session.cookie,
      ...(method === 'GET' ? {} : { origin: ORIGIN, 'x-csrf-token': session.csrf }),
      ...headers,
    },
    ...(body && { payload: body }),
  });
  return { status: response.statusCode, headers: response.headers, body: response.json<Json>() };
}

const set = (session: Session, environmentId: string, body: Json, organization = 'demo') =>
  call(
    session,
    'POST',
    `/org/api/environment/${environmentId}/set-maintenance`,
    { 'x-organization': organization },
    body,
  );
const dashboard = (session: Session, environmentId: string, path = '/dashboard/context') =>
  call(session, 'GET', `/env/api${path}`, { 'x-environment': environmentId });
const get = (environmentId: string) =>
  call(owner, 'GET', `/org/api/environment/${environmentId}`, { 'x-organization': 'demo' });

const errorOf = (result: { body: Json }) => (result.body as unknown as ErrorBody).errors[0];
const maintenanceOf = (result: { body: Json }) => result.body['maintenance'] as Maintenance;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();

async function row(environmentId: string) {
  const [found] = await inOrganization(() =>
    db
      .select()
      .from(schema.environment)
      .where(sql`id = ${environmentId}::uuid`),
  );
  if (!found) throw new Error('no such environment');
  return found;
}

async function key(environmentId: string, kind: EnvironmentKeyKind): Promise<string> {
  const generated = generateToken(kind, 'live');
  const publishable = kind === 'publishable';
  await inOrganization(() =>
    db.insert(schema.apiKey).values({
      id: newId(),
      organization_id: organizationId,
      store_id: storeId,
      environment_id: environmentId,
      kind,
      mode: 'live',
      name: `key ${newId()}`,
      token_prefix: generated.prefix as 'sk_live_',
      token_hint: generated.hint,
      secret_hash: publishable ? null : hashToken(generated.token, DEVELOPMENT_API_KEY_PEPPER),
      hash_key_id: publishable ? null : 'v1',
      publishable_token: publishable ? generated.token : null,
      channel_ids: publishable ? [newId()] : null,
    }),
  );
  return generated.token;
}

const withKey = (
  token: string,
  host: string,
  url: string,
  init: { method?: 'POST'; payload?: Json; headers?: Record<string, string> } = {},
) =>
  app.inject({
    method: init.method ?? 'GET',
    url,
    headers: { host, authorization: `Bearer ${token}`, ...init.headers },
    ...(init.payload && { payload: init.payload }),
  });

/** A member with one system role; store roles hold on the whole organization too. */
async function member(email: string, roleKey: string, language = 'en'): Promise<void> {
  const { userId } = await seedDevUser({ email, password: PASSWORD, fullName: roleKey });
  users[roleKey] = userId;
  await runInScope({ kind: 'platform' }, () =>
    db.execute(
      sql`update user_account set dashboard_language = ${language} where id = ${userId}::uuid`,
    ),
  );
  await inOrganization(async () => {
    const memberId = newId();
    await db.insert(schema.organizationMember).values({
      id: memberId,
      organization_id: organizationId,
      user_account_id: userId,
      source: 'invitation',
    });
    const [role] = await db
      .select({ id: schema.role.id })
      .from(schema.role)
      .where(sql`key = ${roleKey}`);
    await db.insert(schema.roleAssignment).values({
      organization_id: organizationId,
      member_id: memberId,
      role_id: role?.id ?? '',
      scope_type: 'organization',
    });
  });
}

beforeAll(async () => {
  database = await startTestDatabase();
  configureDatabase({ appUrl: database.appUrl, platformUrl: database.platformUrl });
  const authRuntime = createAuthRuntime({
    secret: 's'.repeat(40),
    apiBaseUrl: `https://${HOST}`,
    dashboardBaseUrl: ORIGIN,
    secureCookies: false,
    allowedOrigins: [ORIGIN],
    mailer,
    events: new InMemoryDomainEvents(),
  });
  app = await createApp({ logLevel: 'silent', platformDomain: PLATFORM }, { authRuntime });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();

  const seeded = await seedDevUser({
    email: 'owner@example.com',
    password: PASSWORD,
    fullName: 'Owner',
  });
  users['owner'] = seeded.userId;
  const tenant = await seedDemoTenant(seeded.userId);
  organizationId = tenant.organizationId;
  storeId = tenant.storeId;
  owner = await signIn('owner@example.com');
  const targets = (await call(owner, 'GET', '/org/api/dashboard/switch-targets', {}))
    .body as unknown as SwitchTargets;
  const place = async (type: 'production' | 'sandbox') => {
    const id = targets.environments.find((e) => e.type === type)?.id ?? '';
    const uuid = decodePublicId('env', id) ?? '';
    return { id, uuid, host: `${(await row(uuid)).slug}.eu-central.api.${PLATFORM}` };
  };
  production = await place('production');
  sandbox = await place('sandbox');
  await member('dev@example.com', 'developer', 'bs');
  await member('orders@example.com', 'order_manager');
  developer = await signIn('dev@example.com');
  orderManager = await signIn('orders@example.com');
}, 120_000);

afterEach(async () => {
  clock = new Date();
  sweepMail.sent.length = 0;
  for (const place of [production, sandbox]) {
    const { status } = await row(place.uuid);
    if (status === 'maintenance') {
      expect((await set(owner, place.id, { enabled: false })).status).toBe(200);
    }
  }
});

afterAll(async () => {
  await app.close();
  await closeDatabase();
  await database.stop();
});

describe('closing and opening the shop', () => {
  it('closes with a message and an expected end, changes both, and opens again', async () => {
    const before = await row(production.uuid);
    const end = inHours(3);
    const closed = await set(owner, production.id, {
      enabled: true,
      message: '  Selimo se u novo skladište.  ',
      expected_end_at: end,
    });
    expect(closed.status, JSON.stringify(closed.body)).toBe(200);
    expect(closed.body).toMatchObject({
      id: production.id,
      status: 'maintenance',
      status_reason: 'manual',
      maintenance: { message: 'Selimo se u novo skladište.', expected_end_at: end },
    });
    const first = maintenanceOf(closed);
    expect(new Date(first.auto_ends_at).getTime() - new Date(first.started_at).getTime()).toBe(
      72 * HOUR,
    );

    // Saving again replaces both; it is still the same maintenance.
    const edited = await set(owner, production.id, { enabled: true });
    expect(maintenanceOf(edited)).toMatchObject({
      message: null,
      expected_end_at: null,
      started_at: first.started_at,
    });
    expect((await get(production.id)).body['maintenance']).toEqual(maintenanceOf(edited));

    const opened = await set(owner, production.id, { enabled: false });
    expect(opened.body).toMatchObject({
      status: 'active',
      status_reason: 'none',
      maintenance: null,
    });
    const after = await row(production.uuid);
    expect(after).toMatchObject({
      maintenance_message: null,
      maintenance_started_at: null,
      maintenance_expected_end_at: null,
      maintenance_auto_ends_at: null,
      maintenance_reminded_at: null,
      version: before.version + 3,
    });
  });

  it('opening an open shop changes nothing', async () => {
    const before = await row(production.uuid);
    const again = await set(owner, production.id, { enabled: false });
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ status: 'active', maintenance: null });
    expect((await row(production.uuid)).version).toBe(before.version);
  });

  it.each([
    ['an end in the past', { expected_end_at: () => inHours(-1) }, 'in_the_past'],
    ['an end more than 30 days ahead', { expected_end_at: () => inHours(24 * 30 + 1) }, 'too_far'],
  ])('refuses %s', async (_name, input, reason) => {
    const refused = await set(owner, production.id, {
      enabled: true,
      expected_end_at: input.expected_end_at(),
    });
    expect(refused.status).toBe(422);
    expect(errorOf(refused)).toMatchObject({
      code: 'INVALID',
      field: 'expected_end_at',
      details: { reason },
    });
    expect((await row(production.uuid)).status).toBe('active');
  });

  it('refuses a message over 500 characters and a date that is none', async () => {
    const long = await set(owner, production.id, { enabled: true, message: 'x'.repeat(501) });
    expect(errorOf(long)).toMatchObject({ field: 'message' });
    const date = await set(owner, production.id, { enabled: true, expected_end_at: 'tomorrow' });
    expect(errorOf(date)).toMatchObject({ field: 'expected_end_at' });
    expect((await row(production.uuid)).status).toBe('active');
  });

  it('an end further than 72 hours moves the automatic end to it', async () => {
    const end = inHours(24 * 10);
    const closed = await set(owner, production.id, { enabled: true, expected_end_at: end });
    expect(maintenanceOf(closed).auto_ends_at).toBe(end);
  });

  it('refuses any other status, and maintenance of the platform', async () => {
    const force = (status: string, reason: string) =>
      inOrganization(() =>
        db.execute(
          sql`update environment set status = ${status}, status_reason = ${reason} where id = ${sandbox.uuid}::uuid`,
        ),
      );
    for (const [status, reason] of [
      ['suspended', 'billing'],
      ['maintenance', 'platform_upgrade'],
    ] as const) {
      await force(status, reason);
      for (const enabled of [true, false]) {
        const refused = await set(owner, sandbox.id, { enabled });
        expect(errorOf(refused), `${status} ${String(enabled)}`).toMatchObject({
          code: 'STATE_TRANSITION',
          details: { from: status, reason },
        });
      }
    }
    await force('active', 'none');
  });

  it('two people closing at the same time leave one maintenance', async () => {
    const both = await Promise.all([
      set(owner, sandbox.id, { enabled: true, message: 'one' }),
      set(developer, sandbox.id, { enabled: true, message: 'two' }),
    ]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    const [a, b] = both.map(maintenanceOf);
    expect(a?.started_at).toBe(b?.started_at);
  });

  it('writes events and an audit trail that names the person', async () => {
    await set(owner, sandbox.id, { enabled: true, message: 'Audit' });
    await set(owner, sandbox.id, { enabled: false });
    const events = await inOrganization(() =>
      db
        .select()
        .from(schema.organizationEvent)
        .where(sql`subject_id = ${sandbox.uuid}::uuid`)
        .orderBy(sql`id desc`)
        .limit(4),
    );
    expect(events.map((event) => event.type).sort()).toEqual([
      'environment.maintenance_ended',
      'environment.maintenance_started',
      'environment.status_changed',
      'environment.status_changed',
    ]);
    const started = events.find((event) => event.type === 'environment.maintenance_started');
    expect(started?.data).toMatchObject({
      status: 'maintenance',
      message: 'Audit',
      reason: 'manual',
    });
    const entries = (await inOrganization(() =>
      db
        .select()
        .from(schema.auditLogEntry)
        .orderBy(sql`occurred_at asc`),
    )) as unknown as (ChainRow & { operation: string; actor_id: string })[];
    expect(verifyChain(entries)).toEqual({ ok: true });
    expect(entries.at(-1)).toMatchObject({
      operation: 'environment.set_maintenance',
      actor_id: users['owner'],
    });
  });
});

describe('what closing does not open up', () => {
  it('the address of the store stays frozen (BR-F02-41)', async () => {
    expect((await set(owner, production.id, { enabled: true })).status).toBe(200);
    const renamed = await call(
      owner,
      'PATCH',
      `/org/api/store/${encodePublicId('str', storeId)}`,
      { 'x-organization': 'demo' },
      { slug: 'other-name' },
    );
    expect(renamed.status, JSON.stringify(renamed.body)).toBe(422);
    expect(JSON.stringify(renamed.body)).toContain('frozen_after_activation');
  });
});

describe('who may close it (AC-F02-29a)', () => {
  it('production asks for manage_production, a sandbox only for write', async () => {
    const refused = await set(developer, production.id, { enabled: true });
    expect(refused.status).toBe(403);
    expect(errorOf(refused)).toMatchObject({
      code: 'PERMISSION_DENIED',
      details: { missing_permissions: ['org.environments:manage_production'] },
    });
    expect((await row(production.uuid)).status).toBe('active');
    expect((await set(developer, sandbox.id, { enabled: true })).status).toBe(200);

    // Nor may they open what somebody else closed.
    await set(owner, production.id, { enabled: true });
    expect((await set(developer, production.id, { enabled: false })).status).toBe(403);
    expect((await row(production.uuid)).status).toBe('maintenance');
  });

  it('a person without org.environments:write may not', async () => {
    for (const place of [production, sandbox]) {
      expect((await set(orderManager, place.id, { enabled: true })).status).toBe(403);
    }
  });

  it('an environment of another organization looks like a missing one', async () => {
    const { userId } = await seedDevUser({
      email: 'stranger@example.com',
      password: PASSWORD,
      fullName: 'Stranger',
    });
    await runInScope({ kind: 'platform' }, () =>
      createOwnedOrganization(userId, { name: 'Other', slug: 'other' }),
    );
    const stranger = await signIn('stranger@example.com');
    const own = await set(stranger, production.id, { enabled: true }, 'other');
    expect([own.status, errorOf(own)?.code]).toEqual([404, 'NOT_FOUND']);
    expect((await set(stranger, production.id, { enabled: true })).status).toBe(404);
    expect((await set(owner, 'env_nonsense', { enabled: true })).status).toBe(404);
    expect((await row(production.uuid)).status).toBe('active');
  });
});

describe('what a closed shop answers (AC-F02-29c)', () => {
  it('tells shoppers and keys the message, the expected end and when to come back', async () => {
    const secret = await key(production.uuid, 'secret');
    const publishable = await key(production.uuid, 'publishable');
    const surfaces = [
      () => withKey(publishable, production.host, '/storefront/api/category/tree'),
      () => withKey(secret, production.host, '/storefront/api/category/tree'),
      () => withKey(secret, production.host, '/admin/api/product'),
      () =>
        withKey(secret, production.host, '/mcp', {
          method: 'POST',
          headers: { accept: 'application/json, text/event-stream' },
          payload: {
            jsonrpc: '2.0',
            id: 1,
            method: 'initialize',
            params: {
              protocolVersion: '2025-06-18',
              capabilities: {},
              clientInfo: { name: 'test', version: '1' },
            },
          },
        }),
    ];
    for (const ask of surfaces) expect((await ask()).statusCode).not.toBe(503);

    const end = inHours(2);
    await set(owner, production.id, {
      enabled: true,
      message: 'Vraćamo se "uskoro" 🙂',
      expected_end_at: end,
    });
    for (const [index, ask] of surfaces.entries()) {
      const response = await ask();
      expect(response.statusCode, `surface ${String(index)}: ${response.body}`).toBe(503);
      const retry = Number(response.headers['retry-after']);
      expect(retry).toBeGreaterThan(2 * 3600 - 60);
      expect(retry).toBeLessThanOrEqual(2 * 3600);
      expect(response.json<ErrorBody>().errors[0]).toMatchObject({
        code: 'MAINTENANCE',
        details: { message: 'Vraćamo se "uskoro" 🙂', expected_end_at: end, retry_after: retry },
      });
    }
    // The other environment of the store keeps working.
    const other = await key(sandbox.uuid, 'secret');
    expect((await withKey(other, sandbox.host, '/admin/api/product')).statusCode).toBe(200);

    await set(owner, production.id, { enabled: false });
    for (const ask of surfaces) expect((await ask()).statusCode).not.toBe(503);
  });

  it('says 300 seconds without an expected end and once it has passed', async () => {
    const secret = await key(production.uuid, 'secret');
    await set(owner, production.id, { enabled: true });
    const ask = () => withKey(secret, production.host, '/admin/api/product');
    const without = await ask();
    expect(without.headers['retry-after']).toBe('300');
    expect(without.json<ErrorBody>().errors[0]?.details).toMatchObject({
      message: null,
      expected_end_at: null,
    });
    await inOrganization(() =>
      db.execute(
        sql`update environment set maintenance_expected_end_at = now() - interval '1 minute' where id = ${production.uuid}::uuid`,
      ),
    );
    const late = await ask();
    // The expected end alone does not open the shop.
    expect([late.statusCode, late.headers['retry-after']]).toEqual([503, '300']);
  });

  it('keeps the dashboard open only for those who may open the shop again', async () => {
    await set(owner, production.id, { enabled: true, message: 'Popis' });
    await set(owner, sandbox.id, { enabled: true });
    const context = await dashboard(owner, production.id);
    expect(context.status).toBe(200);
    expect(context.body['environment']).toMatchObject({
      status: 'maintenance',
      maintenance: { message: 'Popis', expected_end_at: null },
    });
    expect((await dashboard(owner, production.id, '/product')).status).toBe(200);
    expect((await dashboard(developer, sandbox.id)).status).toBe(200);

    for (const [person, place] of [
      [developer, production],
      [orderManager, production],
      [orderManager, sandbox],
    ] as const) {
      const closed = await dashboard(person, place.id);
      expect(closed.status).toBe(503);
      expect(errorOf(closed)?.code).toBe('MAINTENANCE');
    }
    // They still see the store in the switcher, marked as closed.
    const targets = await call(orderManager, 'GET', '/org/api/dashboard/switch-targets', {});
    const seen = (targets.body as unknown as SwitchTargets).environments;
    expect(seen.find((e) => e.id === production.id)?.status).toBe('maintenance');

    await set(owner, production.id, { enabled: false });
    expect((await dashboard(orderManager, production.id)).status).toBe(200);
    expect((await dashboard(owner, production.id)).body['environment']).toMatchObject({
      status: 'active',
      maintenance: null,
    });
  });

  it('resolves the maintenance of an environment by id and by host, and only while closed', async () => {
    const resolver = new DatabaseEnvironmentResolver(PLATFORM);
    const end = inHours(5);
    expect(await resolver.byHost(production.host)).not.toHaveProperty('maintenance');
    await set(owner, production.id, { enabled: true, message: 'M', expected_end_at: end });
    const expected = {
      status: 'maintenance',
      maintenance: { message: 'M', expectedEndAt: new Date(end) },
    };
    expect(await resolver.byHost(production.host)).toMatchObject(expected);
    expect(await resolver.byId(production.uuid)).toMatchObject(expected);
  });
});

describe('the end that comes by itself (AC-F02-29b)', () => {
  const later = (hours: number, from: string) => {
    clock = new Date(new Date(from).getTime() + hours * HOUR);
  };

  it('reminds once an hour before, then opens the shop as the system', async () => {
    const closed = await set(owner, production.id, { enabled: true });
    const { started_at: start } = maintenanceOf(closed);
    later(70.9, start);
    expect(await sweeper.tick()).toBe(0);
    expect(sweepMail.sent).toHaveLength(0);

    later(71.1, start);
    expect(await sweeper.tick()).toBe(0);
    expect(await sweeper.tick()).toBe(0);
    expect(sweepMail.sent).toEqual([
      {
        template: 'maintenance_ending',
        to: 'owner@example.com',
        locale: 'en',
        params: {
          store_name: 'Demo Store',
          ends_at: maintenanceOf(closed).auto_ends_at,
          open_url: `${ORIGIN}/demo/webshop/${(await row(production.uuid)).slug}/settings/maintenance`,
        },
      },
    ]);

    later(72, start);
    expect(await sweeper.tick()).toBe(1);
    expect(await sweeper.tick()).toBe(0);
    expect(await row(production.uuid)).toMatchObject({
      status: 'active',
      status_reason: 'none',
      maintenance_auto_ends_at: null,
      updated_by_type: 'system',
    });
    const [event] = await inOrganization(() =>
      db
        .select()
        .from(schema.organizationEvent)
        .where(sql`type = 'environment.maintenance_ended'`)
        .orderBy(sql`id desc`)
        .limit(1),
    );
    expect(event).toMatchObject({ actor_type: 'system', data: { reason: 'expired' } });
    const [entry] = await inOrganization(() =>
      db
        .select()
        .from(schema.auditLogEntry)
        .orderBy(sql`occurred_at desc`)
        .limit(1),
    );
    expect(entry).toMatchObject({
      operation: 'environment.set_maintenance',
      actor_type: 'system',
    });
  });

  it('writes to the owners and to the person who saved it, each in their language', async () => {
    const closed = await set(developer, sandbox.id, { enabled: true });
    later(71.5, maintenanceOf(closed).started_at);
    await sweeper.tick();
    expect(sweepMail.sent.map((mail) => [mail.to, mail.locale]).sort()).toEqual([
      ['dev@example.com', 'bs'],
      ['owner@example.com', 'en'],
    ]);
  });

  it('saving it again moves the end and reminds again', async () => {
    const closed = await set(owner, production.id, { enabled: true });
    // As if it had been closed 71.5 hours ago.
    await inOrganization(() =>
      db.execute(
        sql`update environment set maintenance_auto_ends_at = now() + interval '30 minutes' where id = ${production.uuid}::uuid`,
      ),
    );
    await sweeper.tick();
    expect(sweepMail.sent).toHaveLength(1);
    const saved = await set(owner, production.id, { enabled: true, message: 'Još malo' });
    expect(maintenanceOf(saved).started_at).toBe(maintenanceOf(closed).started_at);
    later(1, new Date().toISOString());
    expect(await sweeper.tick()).toBe(0);
    expect((await row(production.uuid)).status).toBe('maintenance');
    later(71.5, new Date().toISOString());
    await sweeper.tick();
    expect(sweepMail.sent).toHaveLength(2);
  });

  it('waits for an expected end that is later than 72 hours', async () => {
    const closed = await set(owner, production.id, {
      enabled: true,
      expected_end_at: inHours(100),
    });
    later(80, maintenanceOf(closed).started_at);
    expect(await sweeper.tick()).toBe(0);
    later(100.1, maintenanceOf(closed).started_at);
    expect(await sweeper.tick()).toBe(1);
  });

  it('a second worker and a person at the same moment open it once', async () => {
    const closed = await set(owner, production.id, { enabled: true });
    later(73, maintenanceOf(closed).started_at);
    const version = (await row(production.uuid)).version;
    const [a, b] = await Promise.all([
      sweeper.tick(),
      sweeper.tick(),
      set(owner, production.id, { enabled: false }),
    ]);
    expect(a + b).toBeLessThanOrEqual(1);
    expect(await row(production.uuid)).toMatchObject({ status: 'active', version: version + 1 });
  });

  it('leaves maintenance of the platform alone', async () => {
    await inOrganization(() =>
      db.execute(
        sql`update environment set status = 'maintenance', status_reason = 'platform_upgrade' where id = ${sandbox.uuid}::uuid`,
      ),
    );
    clock = new Date(Date.now() + 1000 * HOUR);
    expect(await sweeper.tick()).toBe(0);
    expect((await row(sandbox.uuid)).status).toBe('maintenance');
    await inOrganization(() =>
      db.execute(
        sql`update environment set status = 'active', status_reason = 'none' where id = ${sandbox.uuid}::uuid`,
      ),
    );
  });
});
