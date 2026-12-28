import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { errorOf, type Json } from './support/catalog-app.js';
import { filter, ok, startErpFixture, type ErpFixture, type PushBody } from './support/erp-sync.js';

/** F24 addendum, slice F24.19: AC-01…AC-09. */

let erp: ErpFixture;

beforeAll(async () => {
  erp = await startErpFixture('erp-sync');
}, 240_000);

afterAll(async () => {
  await erp.app.stop();
});

const stock = (podaci: Json[], izvezeno?: string) => ({
  dataset: 'zaliha',
  ...(izvezeno ? { izvezeno } : {}),
  podaci,
});

const runCount = async () =>
  ok<{ total_count: number }>(await erp.get('/erp-sync-run?include_total=true')).total_count;

describe('resolution of the caller', () => {
  it('answers info to a bound key with erp_sync:read (AC-01)', async () => {
    const token = await erp.boundKey(['erp_sync:read']);
    const info = ok<{ profile: string; datasets: string[]; max_records: Record<string, number> }>(
      await erp.get('/erp-sync/info', token),
    );
    expect(info.profile).toBe('pantheon');
    expect(info.datasets).toContain('zaliha');
    expect(info.max_records['kategorije']).toBe(500);
  });

  it('refuses a key without a binding and a dashboard user (AC-02)', async () => {
    const token = await erp.app.seedKey(['erp_sync:push', 'erp_sync:read']);
    for (const result of [
      await erp.get('/erp-sync/info', token),
      await erp.push(stock([{ sifra: 'A1', kolicina: 1 }]), token),
      await erp.get('/erp-sync/orders', token),
    ]) {
      expect(result.status).toBe(403);
      expect(errorOf(result)?.code).toBe('ERP_SYNC_NOT_BOUND');
    }
    // A dashboard session has no binding either: its actor is a user, not a key.
    const info = erp.app.handlers.get('erp_sync.info');
    await expect(
      erp.app.inEnvironment(
        () =>
          info?.({}, {
            environment: erp.app.env,
            principal: { actor: { type: 'user', id: randomUUID() } },
          } as never) as Promise<unknown>,
      ),
    ).rejects.toMatchObject({ items: [{ code: 'ERP_SYNC_NOT_BOUND' }] });
  });

  it('needs erp_sync:push to push (AC-03)', async () => {
    const token = await erp.boundKey(['erp_sync:read']);
    const result = await erp.push(stock([{ sifra: 'A1', kolicina: 1 }]), token);
    expect(result.status).toBe(403);
    expect(errorOf(result)?.code).toBe('PERMISSION_DENIED');
  });

  it('refuses a disabled connection (AC-04)', async () => {
    ok(await erp.post(`/integration-connection/${erp.connection.id}/disable`));
    const result = await erp.get('/erp-sync/info', erp.erpKey);
    expect(result.status).toBe(409);
    expect(errorOf(result)?.code).toBe('ERP_SYNC_CONNECTION_INACTIVE');
    ok(await erp.post(`/integration-connection/${erp.connection.id}/enable`));
  });

  it('binds only server keys to ERP connections, once (AC-05)', async () => {
    const spare = await erp.keyIdOf(await erp.app.seedKey(['erp_sync:read']));
    const other = ok<{ id: string }>(
      await erp.post('/integration-connection', { definition_key: 'akeneo', name: 'PIM' }),
      201,
    );
    const notErp = await erp.post('/erp-sync-binding', {
      connection_id: other.id,
      api_key_id: spare,
    });
    expect(errorOf(notErp)).toMatchObject({ code: 'INVALID', field: 'connection_id' });

    const publishable = ok<{ id: string }>(
      await erp.post('/api-key', {
        kind: 'publishable',
        name: 'Shop',
        mode: 'live',
        channel_ids: [erp.channel.id],
      }),
      201,
    );
    const refused = await erp.post('/erp-sync-binding', {
      connection_id: erp.connection.id,
      api_key_id: publishable.id,
    });
    expect(errorOf(refused)).toMatchObject({ code: 'INVALID', field: 'api_key_id' });

    const bound = await erp.keyIdOf(erp.erpKey);
    const twice = await erp.post('/erp-sync-binding', {
      connection_id: erp.connection.id,
      api_key_id: bound,
    });
    expect(twice.status).toBe(409);
    expect(errorOf(twice)?.code).toBe('CONFLICT');
  });

  it('unbinds a key', async () => {
    const token = await erp.boundKey(['erp_sync:read']);
    const id = await erp.keyIdOf(token);
    const bindings = ok<{ items: { id: string; api_key_id: string }[] }>(
      await erp.get(`/erp-sync-binding?connection_id=${erp.connection.id}&first=100`),
    ).items;
    const binding = bindings.find((entry) => entry.api_key_id === id);
    ok(await erp.app.call(erp.admin, 'DELETE', `/erp-sync-binding/${binding?.id ?? ''}`));
    expect(errorOf(await erp.get('/erp-sync/info', token))?.code).toBe('ERP_SYNC_NOT_BOUND');
  });
});

describe('the push envelope', () => {
  it('refuses a malformed envelope and writes nothing (AC-06)', async () => {
    const before = await runCount();
    const events = (await erp.app.eventsOf('erp_sync.push_completed')).length;
    const cases: [Json, string][] = [
      [{ podaci: [{}] }, 'INVALID'],
      [{ dataset: 'zaliha', podaci: {} }, 'INVALID'],
      [{ dataset: 'nesto', podaci: [{}] }, 'ERP_SYNC_DATASET_UNKNOWN'],
      [
        stock(Array.from({ length: 2001 }, (_, n) => ({ sifra: `X${String(n)}`, kolicina: 1 }))),
        'ERP_SYNC_TOO_MANY_RECORDS',
      ],
    ];
    for (const [body, code] of cases) {
      const result = await erp.push(body);
      expect(result.status, JSON.stringify(result.body)).toBe(422);
      expect(errorOf(result)?.code).toBe(code);
    }
    expect(await runCount()).toBe(before);
    expect((await erp.app.eventsOf('erp_sync.push_completed')).length).toBe(events);
  });

  it('fails a push whose setting does not resolve', async () => {
    ok(
      await erp.app.call(erp.admin, 'PATCH', `/integration-connection/${erp.connection.id}`, {
        settings: { erp_sync: { warehouse: 'ext:NOPE' } },
      }),
    );
    const result = await erp.push(stock([{ sifra: 'A1', kolicina: 1 }]));
    expect(result.status).toBe(422);
    expect(errorOf(result)).toMatchObject({
      code: 'ERP_SYNC_SETTINGS_INCOMPLETE',
      details: { setting: 'warehouse' },
    });
    ok(
      await erp.app.call(erp.admin, 'PATCH', `/integration-connection/${erp.connection.id}`, {
        settings: { erp_sync: { warehouse: 'ext:WH-ERP' } },
      }),
    );
  });
});

describe('zaliha', () => {
  it('applies the known articles, reports the unknown one and logs the run (AC-07)', async () => {
    const first = await erp.product('S-100');
    const second = await erp.product('S-200');
    const events = (await erp.app.eventsOf('erp_sync.push_completed')).length;
    const result = ok<PushBody>(
      await erp.push(
        stock(
          [
            { sifra: 'S-100', kolicina: 7 },
            { sifra: 'NEMA', kolicina: 3 },
            { sifra: 'S-200', kolicina: -3 },
          ],
          '2026-12-20T10:00:00+01:00',
        ),
      ),
    );
    expect(result).toMatchObject({ dataset: 'stock', received: 3, rejected: 1 });
    expect(result.results).toEqual([
      { index: 1, key: 'NEMA', status: 'rejected', code: 'UNKNOWN_SKU' },
      { index: 2, key: 'S-200', status: 'warning', code: 'NEGATIVE_QUANTITY_CLAMPED' },
    ]);
    // The clamped article had no stock before: 0 stays 0.
    expect([result.applied, result.unchanged]).toEqual([1, 1]);
    expect((await erp.stockOf(first))?.quantity_on_hand).toBe(7);
    expect((await erp.stockOf(second))?.quantity_on_hand).toBe(0);

    const run = ok<Json>(await erp.get(`/erp-sync-run/${result.run_id}`));
    expect(run).toMatchObject({
      profile: 'pantheon',
      direction: 'push',
      dataset: 'stock',
      received: 3,
      applied: 1,
      unchanged: 1,
      rejected: 1,
      rejected_sample: [{ index: 1, key: 'NEMA', code: 'UNKNOWN_SKU' }],
    });
    expect((await erp.app.eventsOf('erp_sync.push_completed')).length).toBe(events + 1);
    const listed = ok<{ items: { id: string }[] }>(
      await erp.get(
        `/erp-sync-run?has_rejected=true&filter=${filter({ dataset: { eq: 'stock' } })}`,
      ),
    ).items;
    expect(listed.map((entry) => entry.id)).toContain(result.run_id);
  });

  it('is safe to repeat and refuses an older snapshot (AC-08)', async () => {
    const id = await erp.product('S-300');
    const body = stock([{ sifra: 'S-300', kolicina: 5 }], '2026-12-21T10:00:00+01:00');
    expect(ok<PushBody>(await erp.push(body)).applied).toBe(1);
    expect(ok<PushBody>(await erp.push(body))).toMatchObject({ applied: 0, unchanged: 1 });
    const older = ok<PushBody>(
      await erp.push(stock([{ sifra: 'S-300', kolicina: 9 }], '2026-12-19T10:00:00+01:00')),
    );
    expect(older).toMatchObject({ applied: 0, rejected: 1 });
    expect(older.results[0]?.code).toBe('STALE_SNAPSHOT');
    expect((await erp.stockOf(id))?.quantity_on_hand).toBe(5);
  });

  it('reports a record it cannot read and applies the rest', async () => {
    const id = await erp.product('S-400');
    const result = ok<PushBody>(
      await erp.push(stock([{ kolicina: 1 }, { sifra: 'S-400', kolicina: 2, extra: 'ignored' }])),
    );
    expect(result).toMatchObject({ applied: 1, rejected: 1 });
    expect(result.results[0]).toMatchObject({ code: 'INVALID_RECORD', field: 'sifra' });
    expect((await erp.stockOf(id))?.quantity_on_hand).toBe(2);
  });
});

describe('kategorije', () => {
  const tree = (name: string) => ({
    dataset: 'kategorije',
    podaci: [
      {
        sifra: 'OPR',
        naziv: 'Oprema',
        podkategorije: [{ sifra: 'BAND', naziv: name }],
        aktivnih_artikala: 4,
      },
      { sifra: 'SPO', naziv: 'Sport', podkategorije: [{ sifra: 'BAND', naziv: 'Trake' }] },
    ],
  });
  const category = (reference: string) => erp.get(`/category/ext:${encodeURIComponent(reference)}`);

  it('creates parents and children and updates a changed name (AC-09)', async () => {
    const first = ok<PushBody>(await erp.push(tree('Bandaze')));
    expect(first).toMatchObject({ received: 4, applied: 4, rejected: 0 });
    const left = ok<{ name: string; parent: { name: string } }>(await category('OPR/BAND'));
    const right = ok<{ name: string; parent: { name: string } }>(await category('SPO/BAND'));
    expect([left.name, left.parent.name]).toEqual(['Bandaze', 'Oprema']);
    expect([right.name, right.parent.name]).toEqual(['Trake', 'Sport']);

    const second = ok<PushBody>(await erp.push(tree('Bandaze i steznici')));
    expect(second).toMatchObject({ applied: 1, unchanged: 3 });
    expect(ok<{ name: string }>(await category('OPR/BAND')).name).toBe('Bandaze i steznici');
  });
});
