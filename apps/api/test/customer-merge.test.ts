import { decodePublicId, encodePublicId } from '@commerce/contracts';
import { db, newId, runInScope, schema, sql } from '@commerce/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateToken } from '../src/api-keys/token.js';
import { CustomersModule } from '../src/customers/customers.module.js';
import {
  errorOf,
  startCatalogApp,
  uniqueName,
  type ApiResult,
  type CatalogApp,
  type Json,
} from './support/catalog-app.js';
import { ok } from './support/order-fixtures.js';
import { placedOrder } from './support/placed-order.js';

/**
 * F14.9 duplicates and merge (§8.8, §8.18): the signals and the report, what moves per module, the
 * dry run, the refusals, AC-F14-12, and the export and erasure of a merged customer.
 */

let app: CatalogApp;
let staff: string;
let clerk: string;
let publishable: string;
let channel: { uuid: string; id: string };

type Person = { id: string; uuid: string; email: string };
type Customer = {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  status: string;
  merged_into: string | null;
  tags: string[];
  note: string | null;
  external_reference: string | null;
  private_metadata: Json;
  groups: { id: string }[];
  stats: { orders_count: number; ltv: { amount: string } };
  default_shipping_address: { street_address_1: string } | null;
};
type Merged = {
  target: Customer;
  moved: Record<string, number>;
  warnings: { code: string; count: number; detail: string | null }[];
  dry_run: boolean;
};

const post = (url: string, body: Json = {}, key = staff) => app.call(key, 'POST', url, body);
const get = (url: string, key = staff) => app.call(key, 'GET', url);
const rows = async <T extends Record<string, unknown>>(query: ReturnType<typeof sql>) =>
  (await app.inEnvironment(() => db.execute<T>(query))).rows;
const execute = (query: ReturnType<typeof sql>) => app.inEnvironment(() => db.execute(query));
const uuidOf = (prefix: 'cus' | 'prd' | 'var', id: string) => decodePublicId(prefix, id) as string;

let sequence = 0;
async function person(fields: Json = {}): Promise<Person> {
  const made = ok<{ id: string; email: string }>(
    await post('/customer', {
      email: `person.${String((sequence += 1))}@example.com`,
      ...fields,
    }),
    201,
  );
  return { id: made.id, uuid: uuidOf('cus', made.id), email: made.email };
}
const merge = (source: Person, target: Person, extra: Json = {}, key = staff) =>
  post(
    '/customer/merge',
    { source_id: source.id, target_id: target.id, confirm_text: target.email, ...extra },
    key,
  );
const order = (who: Person) =>
  placedOrder(app, {
    channelId: channel.uuid,
    customerId: who.uuid,
    email: who.email,
    total: '50.00',
    currency: 'BAM',
    placedAt: new Date(),
  });
const address = (street: string, postal = '78000') => ({
  first_name: 'Ana',
  last_name: 'Kovač',
  street_address_1: street,
  city: 'Banja Luka',
  postal_code: postal,
  country: 'BA',
});

let ipCounter = 0;
async function sf(path: string, body?: Json, token?: string): Promise<ApiResult> {
  const response = await app.app.inject({
    method: body === undefined ? 'GET' : 'POST',
    url: `/storefront/api${path}`,
    remoteAddress: `198.51.101.${String((ipCounter += 1))}`,
    headers: {
      host: '127.0.0.1',
      authorization: `Bearer ${publishable}`,
      ...(token ? { 'x-customer-token': token } : {}),
    },
    ...(body === undefined ? {} : { payload: body }),
  });
  return { status: response.statusCode, body: response.json<Json>() };
}
const PASSWORD = 'Plavi konj 2026!';
async function shopper(): Promise<Person & { token: string }> {
  const email = `shopper.${String((sequence += 1))}@example.com`;
  const made = ok<{ customer: { id: string } }>(
    await sf('/customer/register', { email, password: PASSWORD, channel: channel.id }),
  );
  const uuid = uuidOf('cus', made.customer.id);
  const [requested] = await app.eventsOf('customer.confirmation_requested', uuid);
  const confirmed = ok<{ tokens: { token: string } }>(
    await sf('/customer/confirm-account', { token: (requested?.data as Json)['token'] }),
  );
  return { id: made.customer.id, uuid, email, token: confirmed.tokens.token };
}
const signIn = (email: string) =>
  sf('/customer/token-create', { email, password: PASSWORD, channel: channel.id });

async function product(name: string): Promise<{ id: string; uuid: string; variant: string }> {
  const made = ok<{ id: string; variants: { id: string }[] }>(
    await post('/product', {
      product_type: typeId,
      name,
      primary_category: encodePublicId('cat', newId()),
      variants: [{ sku: uniqueName('SKU').replace(' ', '-') }],
    }),
    201,
  );
  return {
    id: made.id,
    uuid: uuidOf('prd', made.id),
    variant: uuidOf('var', made.variants[0]?.id ?? ''),
  };
}
let typeId: string;

async function review(who: Person, productId: string, values: Partial<Json> = {}): Promise<string> {
  const id = newId();
  await app.inEnvironment(() =>
    db.insert(schema.productReview).values({
      id,
      product_id: productId,
      customer_id: who.uuid,
      author_name: 'Ana',
      rating: 5,
      locale: 'en',
      content_hash: id,
      ...values,
    }),
  );
  return id;
}

beforeAll(async () => {
  app = await startCatalogApp({ slug: 'customer-merge' });
  channel = await app.seedChannel('CM', 'BAM');
  await app.seedChannel('CE', 'EUR');
  staff = await app.seedKey([
    'customers:read',
    'customers:write',
    'customers:merge',
    'customers:export',
    'customers:erase',
    'customers:delete',
    'customer_groups:write',
    'loyalty:read',
    'loyalty:write',
    'loyalty:adjust_points',
    'store_credit:read',
    'store_credit:write',
    'store_credit:approve',
    'reviews:read',
    'reviews:write',
    'products:read',
    'products:write',
    'product_types:write',
    'channels:read',
  ]);
  clerk = await app.seedKey(['customers:read', 'customers:write']);
  const generated = generateToken('publishable', 'live');
  await runInScope({ kind: 'organization', organizationId: app.orgId }, () =>
    db.insert(schema.apiKey).values({
      id: newId(),
      organization_id: app.orgId,
      store_id: app.env.storeId,
      environment_id: app.env.id,
      kind: 'publishable',
      mode: 'live',
      name: 'storefront',
      token_prefix: generated.prefix as 'pk_live_',
      token_hint: generated.hint,
      secret_hash: null,
      hash_key_id: null,
      publishable_token: generated.token,
      permissions: null,
      status: 'active',
    }),
  );
  publishable = generated.token;
  typeId = ok<{ id: string }>(
    await post('/product-type', { name: uniqueName('Type'), has_variants: true }),
    201,
  ).id;
  ok(
    await post('/loyalty/program', {
      name: 'Club',
      liability_currency: 'BAM',
      liability_point_value_amount: '0.01',
      expiry_policy: 'fixed_lot',
      expiry_months: 12,
      channels: [{ channel_id: channel.id, point_value_amount: '0.01' }],
    }),
    201,
  );
  ok(await post('/loyalty/program/activate'));
}, 240_000);
afterAll(() => app.stop());

describe('duplicates (§8.8)', () => {
  const duplicatesOf = async (who: Person) =>
    ok<{ items: { customer: Customer; score: number; signals: string[] }[] }>(
      await get(`/customer/${who.id}/duplicates`),
    ).items.map((item) => [item.customer.id, item.score, item.signals]);

  it('matches emails that reach one mailbox, phones, addresses and names', async () => {
    const ana = await person({
      email: 'Ana.Dupla@gmail.com',
      first_name: 'Ana',
      last_name: 'Dupla',
      phone: '+38765900100',
      addresses: [{ ...address('Dupla 1'), set_default_shipping: true }],
    });
    const gmail = await person({ email: 'anadupla+shop@googlemail.com', phone: '+38765900100' });
    const shared = await person({
      first_name: 'ANA',
      last_name: 'dupla',
      addresses: [{ ...address('Druga 2'), set_default_shipping: true }],
    });
    await person({ email: 'ana.dupla@example.com', first_name: 'Ana', last_name: 'Dupla' });
    // The name and the postal code alone stay under 0.6; with the shared address they pass.
    expect(await duplicatesOf(ana)).toEqual([[gmail.id, 0.97, ['similar_email', 'same_phone']]]);
    ok(await post(`/customer/${shared.id}/addresses`, { ...address('Dupla 1') }), 201);
    expect(await duplicatesOf(ana)).toEqual([
      [gmail.id, 0.97, ['similar_email', 'same_phone']],
      [shared.id, 0.8, ['same_address', 'same_name']],
    ]);
    // A deleted customer cannot merge, so it is no duplicate.
    ok(await app.call(staff, 'DELETE', `/customer/${gmail.id}`));
    expect((await duplicatesOf(ana)).map(([id]) => id)).toEqual([shared.id]);
  });

  it('finds the email of a linked sign-in', async () => {
    const me = await shopper();
    const other = await person();
    await execute(sql`
      insert into customer_identity
        (id, environment_id, customer_login_id, provider, provider_key, provider_subject, email)
      select ${newId()}::uuid, environment_id, id, 'google', 'google', 'g-1', ${other.email}
      from customer_login where customer_id = ${me.uuid}::uuid`);
    expect(await duplicatesOf(other)).toEqual([[me.id, 0.8, ['identity_email']]]);
  });

  it('reports the pairs of the shop, likeliest first and in pages, without placeholders', async () => {
    const pair = await Promise.all([
      person({ email: 'rep.one@gmail.com', phone: '+38765900200' }),
      person({ email: 'repone@gmail.com', phone: '+38765900200' }),
    ]);
    const phones = [
      await person({ phone: '+38765900300' }),
      await person({ phone: '+38765900300' }),
    ];
    // The phone of the shop itself, typed in for 21 people.
    for (let i = 0; i < 21; i += 1) await person({ phone: '+38765000000' });
    type Pair = { customers: Customer[]; score: number; signals: string[] };
    type Page = { items: Pair[]; page_info: { end_cursor: string; has_next_page: boolean } };
    const found: Pair[] = [];
    let after = '';
    do {
      const page = ok<Page>(await get(`/customer-duplicates?first=1${after}`));
      found.push(...page.items);
      after = page.page_info.has_next_page
        ? `&after=${encodeURIComponent(page.page_info.end_cursor)}`
        : '';
    } while (after !== '');
    const ids = found.map((entry) => entry.customers.map((customer) => customer.id).sort());
    expect(ids).toContainEqual(pair.map((who) => who.id).sort());
    expect(ids).toContainEqual(phones.map((who) => who.id).sort());
    expect(new Set(ids.map(String)).size).toBe(ids.length);
    const scores = found.map((entry) => entry.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(found.some((entry) => entry.customers.some((one) => one.phone === '+38765000000'))).toBe(
      false,
    );
    const sure = ok<Page>(await get('/customer-duplicates?min_score=0.9'));
    expect(sure.items.every((entry) => entry.score >= 0.9)).toBe(true);
    expect(sure.items.length).toBeLessThan(found.length);
  });
});

describe('merge (§8.18)', () => {
  it('moves the profile, orders, addresses, notes, groups and history', async () => {
    const group = ok<{ id: string }>(
      await post('/customer-group', { name: uniqueName('VIP'), kind: 'static' }),
      201,
    );
    const source = await person({
      first_name: 'Ana',
      last_name: 'Stara',
      phone: '+38765111000',
      tags: ['gym', 'vip'],
      note: 'Calls at noon',
      external_reference: 'ERP-77',
      addresses: [{ ...address('Ulica 1'), set_default_shipping: true }, address('Ulica 2')],
    });
    const target = await person({
      last_name: 'Nova',
      tags: ['vip'],
      addresses: [address('Ulica 1')],
    });
    ok(await post(`/customer-group/${group.id}/add-members`, { customer_ids: [source.id] }));
    ok(await post(`/customer/${source.id}/notes`, { body: 'Prefers pickup' }), 201);
    await order(source);
    await order(target);

    const preview = ok<Merged>(await merge(source, target, { dry_run: true }));
    expect(preview).toMatchObject({
      dry_run: true,
      moved: { orders: 1, addresses: 1, notes: 1, groups: 1 },
      target: { first_name: 'Ana', last_name: 'Nova', stats: { orders_count: 2 } },
    });
    // Nothing happened.
    expect(ok<Customer>(await get(`/customer/${source.id}`)).status).toBe('active');
    expect(ok<Customer>(await get(`/customer/${target.id}`)).first_name).toBeNull();
    expect(await app.eventsOf('customer.merged', target.uuid)).toHaveLength(0);

    const done = ok<Merged>(
      await merge(source, target, {
        confirm_text: target.email.toUpperCase(),
        field_overrides: { last_name: 'source' },
        reason: 'Same person, ticket 9',
      }),
    );
    expect(done.moved).toEqual(preview.moved);
    expect(done.target).toMatchObject({
      id: target.id,
      email: target.email,
      first_name: 'Ana',
      last_name: 'Stara',
      phone: '+38765111000',
      note: 'Calls at noon',
      external_reference: 'ERP-77',
      tags: ['vip', 'gym'],
      private_metadata: { _merged_emails: [source.email] },
      stats: { orders_count: 2 },
      default_shipping_address: { street_address_1: 'Ulica 1' },
      groups: [{ id: group.id }],
    });
    expect(Number(done.target.stats.ltv.amount)).toBe(100);

    expect(ok<Customer>(await get(`/customer/${source.id}`))).toMatchObject({
      status: 'merged',
      merged_into: target.id,
      external_reference: null,
    });
    const [event] = await app.eventsOf('customer.merged', target.uuid);
    expect(event?.data).toEqual({
      source_customer_id: source.id,
      target_customer_id: target.id,
      moved: done.moved,
    });
    const history = ok<{ items: { type: string; customer_id: string }[] }>(
      await get(`/customer/${target.id}/timeline?first=100`),
    ).items;
    expect(history).toContainEqual(
      expect.objectContaining({ type: 'merged_from', related_customer_id: source.id }),
    );
    expect(history).toContainEqual(
      expect.objectContaining({ type: 'note_added', customer_id: source.id }),
    );
    expect(history.some((entry) => entry.type === 'merged_into')).toBe(false);
    // The closed customer is read-only and cannot merge again.
    expect(errorOf(await merge(source, target))).toMatchObject({
      code: 'STATE_TRANSITION',
      details: { reason: 'customer_not_editable' },
    });
  });

  it('refuses itself, a wrong confirmation, an account into a guest and an open data request', async () => {
    const source = await person();
    const target = await person();
    expect(errorOf(await merge(source, source))).toMatchObject({
      code: 'INVALID',
      field: 'source_id',
      details: { reason: 'same_customer' },
    });
    expect(errorOf(await merge(source, target, { confirm_text: source.email }))).toMatchObject({
      field: 'confirm_text',
      details: { reason: 'confirm_text_mismatch' },
    });
    expect((await merge(source, target, {}, clerk)).status).toBe(403);
    await execute(sql`update customer set is_guest_profile = true where id = ${target.uuid}::uuid`);
    expect(errorOf(await merge(source, target, { dry_run: true }))).toMatchObject({
      details: { reason: 'target_is_guest' },
    });
    // The other way round is the usual case.
    ok(
      await post('/gdpr-request', {
        type: 'export',
        customer_id: target.id,
        legal_basis_note: 'x',
      }),
      201,
    );
    expect(errorOf(await merge(target, source))).toMatchObject({
      details: { reason: 'data_request_open' },
    });
    await execute(
      sql`update gdpr_request set status = 'completed' where customer_id = ${target.uuid}::uuid`,
    );
    expect(ok<Merged>(await merge(target, source)).moved).toEqual({ data_requests: 1 });
  });

  it('AC-F14-12: keeps one review per product and adjusts the summary', async () => {
    const source = await person();
    const target = await person();
    const voter = await person();
    const [shared, own] = [await product('Girja'), await product('Traka')];
    const kept = await review(source, shared.uuid, {
      status: 'published',
      is_verified_purchase: true,
      published_at: new Date(),
    });
    const dropped = await review(target, shared.uuid, { rating: 1 });
    const other = await review(source, own.uuid, { status: 'published', rating: 4 });
    const third = await review(voter, own.uuid, { status: 'published', helpful_count: 2 });
    await app.inEnvironment(() =>
      db.insert(schema.reviewVote).values(
        [source, target].map((who) => ({
          review_id: third,
          voter_key: `cus:${who.uuid}`,
          customer_id: who.uuid,
          value: 'helpful' as const,
        })),
      ),
    );
    ok(await post('/product-rating-summary/recompute', { all: true }));
    const done = ok<Merged>(await merge(source, target));
    expect(done.warnings).toEqual([{ code: 'duplicate_review', count: 1, detail: 'Girja' }]);
    expect(
      await rows(sql`
        select id, customer_id, deleted_at is not null as gone, moderation_note as note
        from product_review where id in (${kept}::uuid, ${dropped}::uuid, ${other}::uuid)
        order by array_position(array[${kept}, ${dropped}, ${other}]::uuid[], id)`),
    ).toEqual([
      { id: kept, customer_id: target.uuid, gone: false, note: null },
      { id: dropped, customer_id: target.uuid, gone: true, note: 'merged duplicate' },
      { id: other, customer_id: target.uuid, gone: false, note: null },
    ]);
    expect(
      ok<{ items: Json[] }>(await get(`/product-rating-summary?product_ids=${shared.id}`)).items[0],
    ).toMatchObject({ review_count: 1, rating_average: '5.00' });
    // One person, one vote.
    expect(
      await rows(sql`
        select r.helpful_count as n, v.voter_key as key
        from product_review r join review_vote v on v.review_id = r.id where r.id = ${third}::uuid`),
    ).toEqual([{ n: 1, key: `cus:${target.uuid}` }]);
  });

  it('joins store credit into one ledger that still adds up', async () => {
    const source = await person();
    const target = await person();
    const credit = async (who: Person, amount: string, currency = 'BAM') =>
      ok(
        await post('/store-credit/credit', {
          customer_id: who.id,
          amount,
          currency,
          reason_code: 'service_recovery',
          idempotency_key: `same-${amount}`,
        }),
      );
    await credit(target, '10.00');
    await credit(source, '5.00');
    await credit(source, '10.00');
    await credit(target, '1.00');
    await credit(source, '7.00', 'EUR');
    const done = ok<Merged>(await merge(source, target));
    expect(done.moved).toMatchObject({ store_credit_entries: 3 });
    expect(
      await rows(sql`
        select currency, balance_amount::float as balance, lifetime_credited_amount::float as credited
        from store_credit_account where customer_id = ${target.uuid}::uuid order by currency`),
    ).toEqual([
      { currency: 'BAM', balance: 26, credited: 26 },
      { currency: 'EUR', balance: 7, credited: 7 },
    ]);
    const ledger = await rows<{ balance: number }>(sql`
      select balance_after_amount::float as balance from store_credit_transaction
      where customer_id = ${target.uuid}::uuid and currency = 'BAM' order by occurred_at, id`);
    expect(ledger.map((row) => row.balance)).toEqual([10, 15, 25, 26]);
  });

  it('joins loyalty points, referral codes and referrals of each other (E13)', async () => {
    const source = await person();
    const target = await person();
    const friend = await person();
    const members = new Map<string, string>();
    for (const who of [source, target]) {
      const member = ok<{ id: string }>(
        await post('/loyalty/members/enroll', { customer_id: who.id }),
      );
      members.set(who.id, member.id);
    }
    const adjust = async (who: Person, points: number, extra: Json = {}) =>
      ok(
        await post('/loyalty/points/adjust', {
          customer_id: who.id,
          points,
          reason_code: points > 0 ? 'goodwill' : 'correction',
          ...extra,
        }),
      );
    await adjust(source, 100);
    await adjust(target, 30);
    await adjust(source, -40);
    await adjust(source, 20, { available_immediately: false });
    const codes = { source: newId(), target: newId() };
    const own = newId();
    const invited = newId();
    await app.inEnvironment(async () => {
      const program = newId();
      await db.insert(schema.referralProgram).values({
        id: program,
        status: 'active',
        referrer_reward: { type: 'none' },
        referee_reward: { type: 'none' },
        fraud_settings: {} as never,
      });
      await db.insert(schema.referralCode).values([
        { id: codes.source, referral_program_id: program, customer_id: source.uuid, code: 'SRC-1' },
        { id: codes.target, referral_program_id: program, customer_id: target.uuid, code: 'TRG-1' },
      ]);
      const base = {
        referral_program_id: program,
        referral_code_id: codes.source,
        referrer_customer_id: source.uuid,
        source: 'link' as const,
        expires_at: new Date(Date.now() + 86_400_000),
      };
      await db.insert(schema.referral).values([
        { ...base, id: own, referee_customer_id: target.uuid },
        { ...base, id: invited, referee_customer_id: friend.uuid },
      ]);
    });

    const done = ok<Merged>(await merge(source, target));
    expect(done.moved).toMatchObject({ loyalty_points: 80 });
    expect(done.warnings).toEqual([
      { code: 'referral_rejected', count: 1, detail: null },
      { code: 'referral_code_disabled', count: 1, detail: null },
    ]);
    const id = members.get(target.id) as string;
    const joined = { balance_available: 90, balance_pending: 20, points_debt: 0 };
    expect(ok(await get(`/loyalty/member?id=${id}`))).toMatchObject(joined);
    // The balances are those of the ledger.
    expect(ok(await post(`/loyalty/members/${id}/recalculate`, { id }))).toMatchObject(joined);
    const ledger = await rows<{ available: number; pending: number }>(sql`
      select balance_after_available as available, balance_after_pending as pending
      from loyalty_points_ledger where customer_id = ${target.uuid}::uuid order by occurred_at, id`);
    expect(ledger.map((row) => [row.available, row.pending])).toEqual([
      [100, 0],
      [130, 0],
      [90, 0],
      [90, 20],
    ]);
    expect(
      await rows(sql`select id, status, rejected_reason as reason, referrer_customer_id as who
        from referral where id in (${own}::uuid, ${invited}::uuid) order by reason nulls last`),
    ).toEqual([
      { id: own, status: 'rejected', reason: 'self_referral', who: target.uuid },
      { id: invited, status: 'pending', reason: null, who: target.uuid },
    ]);
  });

  it('keeps an opt-out, and an opt-in only for the address it was given for', async () => {
    const source = await person({ phone: '+38765222000' });
    const target = await person({ phone: '+38765222000' });
    const consent = (
      who: Person,
      channelName: 'email' | 'sms',
      status: 'subscribed' | 'unsubscribed',
      day: number,
    ) => {
      const at = new Date(Date.UTC(2026, 0, day));
      return {
        customer_id: who.uuid,
        channel: channelName,
        status,
        source: 'api' as const,
        ...(status === 'subscribed' ? { consented_at: at } : { revoked_at: at }),
      };
    };
    const consentsOf = (who: Person) =>
      rows(sql`select channel, status, source from messaging_consent
        where customer_id = ${who.uuid}::uuid order by channel`);
    await app.inEnvironment(() =>
      db.insert(schema.messagingConsent).values([
        // Opted out after the other opted in: the opt-out holds.
        consent(target, 'email', 'subscribed', 1),
        consent(source, 'email', 'unsubscribed', 2),
        // The same phone: the later opt-in counts.
        consent(target, 'sms', 'unsubscribed', 1),
        consent(source, 'sms', 'subscribed', 2),
      ]),
    );
    const done = ok<Merged>(await merge(source, target));
    expect(done.moved).toMatchObject({ consents: 2 });
    expect(await consentsOf(target)).toEqual([
      { channel: 'email', status: 'unsubscribed', source: 'merge' },
      { channel: 'sms', status: 'subscribed', source: 'merge' },
    ]);
    const [changed] = await app.eventsOf('messaging.consent.changed', target.uuid);
    expect(changed?.data).toMatchObject({ source: 'merge' });

    const fresh = await person();
    const reader = await person();
    await app.inEnvironment(() =>
      db.insert(schema.messagingConsent).values(consent(reader, 'email', 'subscribed', 3)),
    );
    expect(ok<Merged>(await merge(reader, fresh)).warnings).toEqual([
      { code: 'consent_not_moved', count: 1, detail: null },
    ]);
    expect(await consentsOf(fresh)).toEqual([]);
  });

  it('moves the sign-in an account lacks, and signs the source out', async () => {
    // Staff made the target by hand; nobody ever signed in to it.
    const source = await shopper();
    const target = await person();
    expect(ok<Merged>(await merge(source, target)).moved).toMatchObject({ sign_in_methods: 1 });
    expect((await sf('/customer/me', undefined, source.token)).status).toBe(401);
    expect((await signIn(source.email)).status).not.toBe(200);
    expect(ok<{ customer: { id: string } }>(await signIn(target.email)).customer.id).toBe(
      target.id,
    );

    // Both have a password: the target's stays, and staff are told.
    const second = await shopper();
    expect(ok<Merged>(await merge(second, target)).warnings).toEqual([
      { code: 'password_dropped', count: 1, detail: null },
    ]);
    ok(await signIn(target.email));
  });

  it('joins wishlists, checkouts, requests and the rest, and leaves nothing behind', async () => {
    const source = await person();
    const target = await person();
    const goods = [await product('Uže'), await product('Lopta')];
    const list = async (who: Person, items: [string, number][], name?: string) => {
      const id = newId();
      await app.inEnvironment(async () => {
        await db.insert(schema.wishlist).values({
          id,
          customer_id: who.uuid,
          channel_id: channel.uuid,
          is_default: name === undefined,
          item_count: items.length,
          ...(name ? { name } : {}),
        });
        await db
          .insert(schema.wishlistItem)
          .values(
            items.map(([product_id, quantity]) => ({ wishlist_id: id, product_id, quantity })),
          );
      });
      return id;
    };
    const [first, second] = goods.map((entry) => entry.uuid) as [string, string];
    const main = await list(target, [[first, 1]]);
    await list(target, [[first, 1]], 'Poklon');
    await list(source, [
      [first, 3],
      [second, 1],
    ]);
    await list(source, [[second, 1]], 'poklon');
    await app.inEnvironment(async () => {
      await db.insert(schema.stockNotificationRequest).values({
        variant_id: goods[0]?.variant as string,
        product_id: first,
        channel_id: channel.uuid,
        customer_id: source.uuid,
        email: source.email,
        locale: 'en',
        source: 'storefront',
        expires_at: new Date(Date.now() + 86_400_000),
        cancel_token_hash: 'x',
      });
      await db.execute(sql`
        insert into customer_profile (environment_id, customer_id, attributes)
        select environment_id, id, jsonb_build_object('size', email::text, lower(left(email::text, 9)), 1)
        from customer where id in (${source.uuid}::uuid, ${target.uuid}::uuid)`);
    });
    const done = ok<Merged>(await merge(source, target));
    expect(done.moved).toMatchObject({ wishlist_items: 3, stock_notifications: 1 });
    const lists = await rows(sql`
      select w.name, w.item_count as n, coalesce(sum(i.quantity), 0)::int as pieces
      from wishlist w left join wishlist_item i on i.wishlist_id = w.id
      where w.customer_id = ${target.uuid}::uuid group by w.id order by lower(w.name) collate "C"`);
    expect(lists).toEqual([
      { name: 'Poklon', n: 1, pieces: 1 },
      { name: 'poklon (2)', n: 1, pieces: 1 },
      { name: 'Wishlist', n: 2, pieces: 4 },
    ]);
    expect(main).toBeTruthy();
    const [profile] = await rows<{ attributes: Json }>(
      sql`select attributes from customer_profile where customer_id = ${target.uuid}::uuid`,
    );
    expect(profile?.attributes['size']).toBe(target.email);
    expect(Object.keys(profile?.attributes ?? {})).toHaveLength(3);
  });

  it('every table with a customer knows what a merge does with it', async () => {
    // A new one joins `merge`, `export` and `erase` of its module's `personal-data.ts` (§8.18),
    // then this list.
    const columns = await rows<{ name: string }>(sql`
      select c.relname || '.' || a.attname as name
      from pg_attribute a join pg_class c on c.oid = a.attrelid
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
        and not c.relispartition and not a.attisdropped
        and a.atttypid = 'uuid'::regtype and a.attname like '%customer_id'`);
    expect(columns.map((column) => column.name).sort()).toEqual([...HANDLED, ...STAYS].sort());
    // And no row names a customer that was merged.
    const left: string[] = [];
    for (const name of HANDLED) {
      const [table, column] = name.split('.') as [string, string];
      const [found] = await rows<{ n: number }>(sql`
        select count(*)::int as n from ${sql.identifier(table)}
        where ${sql.identifier(column)} in (select id from customer where status = 'merged')`);
      if (found?.n !== 0) left.push(name);
    }
    expect(left).toEqual([]);
  });

  it('follows a chain of merges in the timeline, the export and the erasure', async () => {
    const [first, second, last] = [await person(), await person(), await person()];
    ok(await merge(first, second));
    ok(await merge(second, last));
    expect(ok<Customer>(await get(`/customer/${first.id}`)).merged_into).toBe(last.id);
    const history = ok<{ items: { customer_id: string }[] }>(
      await get(`/customer/${last.id}/timeline?first=100`),
    ).items;
    expect(new Set(history.map((entry) => entry.customer_id))).toEqual(
      new Set([first.id, second.id, last.id]),
    );
    ok(
      await post('/gdpr-request', {
        type: 'erasure',
        customer_id: last.id,
        legal_basis_note: 'x',
        immediate: true,
      }),
      201,
    );
    await app.app.get(CustomersModule).runDataRequests();
    const erased = await rows<{ status: string; email: string }>(sql`
      select status, email::text from customer
      where id in (${first.uuid}::uuid, ${second.uuid}::uuid, ${last.uuid}::uuid)`);
    expect(erased.map((row) => row.status)).toEqual(['erased', 'erased', 'erased']);
    expect(erased.every((row) => row.email.startsWith('erased-'))).toBe(true);
  });
});

const HANDLED = [
  'broadcast_recipient.customer_id',
  'checkout.customer_id',
  'conversion_attribution.customer_id',
  'customer_address.customer_id',
  'customer_group_member.customer_id',
  'customer_login.customer_id',
  'customer_note.customer_id',
  'customer_profile.customer_id',
  'customer_token.customer_id',
  'digital_download_link.customer_id',
  'gdpr_request.customer_id',
  'gift_card.issued_to_customer_id',
  'journey_enrollment.customer_id',
  'loyalty_member.customer_id',
  'loyalty_points_ledger.customer_id',
  'loyalty_redemption.customer_id',
  'message.customer_id',
  'message_event.customer_id',
  'messaging_consent.customer_id',
  'messaging_consent_event.customer_id',
  'payment_transaction.customer_id',
  'price_list_assignment.customer_id',
  'product_review.customer_id',
  'promotion_redemption.customer_id',
  'referral.referee_customer_id',
  'referral.referrer_customer_id',
  'referral_code.customer_id',
  'referral_invitation.customer_id',
  'review_report.customer_id',
  'review_request.customer_id',
  'review_vote.customer_id',
  'sales_order.customer_id',
  'search_query_log.customer_id',
  'segment_membership.customer_id',
  'stock_notification_request.customer_id',
  'store_credit_account.customer_id',
  'store_credit_transaction.customer_id',
  'tax_exemption.customer_id',
  'voucher_code.assigned_customer_id',
  'voucher_redemption.customer_id',
  'wishlist.customer_id',
];
/** Columns that keep the merged customer: its history, its ended sessions, and who it became. */
const STAYS = [
  'customer.merged_into_customer_id',
  'customer_event.customer_id',
  'customer_event.related_customer_id',
  'customer_session.customer_id',
];
