import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Json } from './support/catalog-app.js';
import { ok, startErpFixture, type ErpFixture, type PushBody } from './support/erp-sync.js';

/** F24 addendum, slice F24.21: AC-15…AC-18. */

type Listing = { channel: string; price: string | null };
type VariantBody = { id: string; channel_listings: Listing[] };

let erp: ErpFixture;
let taxClass: string;
let priceList: string;
let group: string;

beforeAll(async () => {
  erp = await startErpFixture('erp-sync-prices', { tax_classes: { '17': 'ext:PDV17' } });
  taxClass = ok<{ id: string }>(
    await erp.post('/tax-class', { name: 'PDV 17', external_reference: 'PDV17' }),
    201,
  ).id;
  ok(
    await erp.post('/tax-rate/upsert', {
      items: [{ tax_class_id: taxClass, country_code: 'PL', rate: '17' }],
    }),
  );
  group = ok<{ id: string }>(
    await erp.post('/customer-group', { name: 'Veleprodaja', key: 'veleprodaja' }),
    201,
  ).id;
  priceList = ok<{ id: string }>(
    await erp.post('/price-list', {
      name: 'Veleprodaja',
      currency: 'BAM',
      channel_id: erp.channel.id,
      activate: true,
      assignments: [{ type: 'customer_group', id: group }],
    }),
    201,
  ).id;
  const connection = ok<{ version: number; settings: { erp_sync: Json } }>(
    await erp.get(`/integration-connection/${erp.connection.id}`),
  );
  ok(
    await erp.app.call(erp.admin, 'PATCH', `/integration-connection/${erp.connection.id}`, {
      settings: {
        erp_sync: {
          ...connection.settings.erp_sync,
          groups: [{ code: '7', customer_group: group, price_list: priceList }],
        },
      },
    }),
  );
  ok(await erp.push({ dataset: 'kategorije', podaci: [{ sifra: '10', naziv: 'Obuća' }] }));
  ok(
    await erp.push({
      dataset: 'artikli',
      podaci: ['30001', '30002', '30003'].map((sifra) => ({
        sifra,
        naziv: `Artikal ${sifra}`,
        aktivan: true,
        pdv_procenat: 17,
        kategorija_sifra: '10',
      })),
    }),
  );
}, 240_000);

afterAll(async () => {
  await erp.app.stop();
});

const push = async (dataset: string, ...podaci: Json[]) =>
  ok<PushBody>(await erp.push({ dataset, podaci }));

const variantOf = async (sku: string) => ok<VariantBody>(await erp.get(`/variant/sku:${sku}`));

const priceOf = async (sku: string) =>
  Number(
    (await variantOf(sku)).channel_listings.find((l) => l.channel === erp.channel.id)?.price ?? NaN,
  );

const withTaxIncluded = async (included: boolean) => {
  ok(
    await erp.app.call(erp.admin, 'PATCH', `/channel/${erp.channel.id}/tax-config`, {
      prices_entered_with_tax: included,
      price_conversion: 'keep_amounts',
    }),
  );
};

describe('cijene', () => {
  it('stores the gross or the net price, as the channel takes it (AC-15)', async () => {
    await withTaxIncluded(true);
    expect(await push('cijene', { sifra: '30001', cijena_bez_pdv: 84.1026 })).toMatchObject({
      applied: 1,
      rejected: 0,
    });
    expect(await priceOf('30001')).toBe(98.4);

    await withTaxIncluded(false);
    await push('cijene', { sifra: '30002', cijena_bez_pdv: 84.1026, mpc_sa_pdv: 98.4 });
    expect(await priceOf('30002')).toBe(84.1);
    await withTaxIncluded(true);
  });

  it('refuses an unknown article and counts an unchanged price (AC-16)', async () => {
    await push('cijene', { sifra: '30003', mpc_sa_pdv: 11.7 });
    const result = await push(
      'cijene',
      { sifra: '30003', mpc_sa_pdv: 11.7 },
      { sifra: '99999', mpc_sa_pdv: 5 },
    );
    expect(result).toMatchObject({ applied: 0, unchanged: 1, rejected: 1 });
    expect(result.results).toEqual([
      { index: 1, key: '99999', status: 'rejected', code: 'UNKNOWN_SKU' },
    ]);
  });

  it('sets the first price of a published product', async () => {
    const product = ok<{ product_id: string }>(await erp.get('/variant/sku:30001')).product_id;
    ok(await erp.post(`/product/${product}/activate`));
    ok(
      await erp.app.call(erp.admin, 'PATCH', `/product/${product}`, {
        channel_listings: [{ channel: erp.channel.id, is_published: true }],
      }),
    );
    expect(await push('cijene', { sifra: '30001', mpc_sa_pdv: 99 })).toMatchObject({ applied: 1 });
    expect(await priceOf('30001')).toBe(99);
  });
});

describe('cijene_grupa', () => {
  it('writes the price list of the mapped group, which its customers then get (AC-17)', async () => {
    await push('cijene', { sifra: '30002', mpc_sa_pdv: 100 });
    const record = { pricelist_cid: 7, sifra: '30002', cijena_bez_pdv: 70, cijena_sa_pdv: 81.9 };
    expect(await push('cijene_grupa', record)).toMatchObject({ applied: 1, rejected: 0 });
    expect(await push('cijene_grupa', record)).toMatchObject({ applied: 0, unchanged: 1 });

    const customer = ok<{ id: string }>(
      await erp.post('/customer', { email: 'kupac@example.test' }),
      201,
    ).id;
    ok(await erp.post(`/customer-group/${group}/add-members`, { customer_ids: [customer] }));
    const variant = (await variantOf('30002')).id;
    const resolved = ok<{ items: { base_unit_price: string | null }[] }>(
      await erp.post('/price/resolve', {
        channel_id: erp.channel.id,
        variant_ids: [variant],
        customer_id: customer,
      }),
    );
    expect(Number(resolved.items[0]?.base_unit_price)).toBe(81.9);
  });

  it('refuses a group the connection does not map (AC-18)', async () => {
    const result = await push('cijene_grupa', {
      pricelist_cid: '8',
      sifra: '30002',
      cijena_sa_pdv: 50,
    });
    expect(result.results).toEqual([
      { index: 0, key: '30002', status: 'rejected', code: 'UNMAPPED_GROUP' },
    ]);
  });
});
