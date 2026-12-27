import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Json } from './support/catalog-app.js';
import { ok, startErpFixture, type ErpFixture, type PushBody } from './support/erp-sync.js';

/** F24 addendum, slice F24.20: AC-10…AC-14. */

type ProductBody = {
  id: string;
  name: string;
  status: string;
  version: number;
  external_reference: string;
  primary_category: string | null;
  tax_class: string | null;
  description_plaintext: string | null;
  metadata: { erp?: { unit?: string; barcodes?: string[] } };
  channel_listings: { channel: string; is_published: boolean }[];
  variants: { sku: string; gtin: string | null; weight_grams: string | null }[];
};

let erp: ErpFixture;
let category: string;
let taxClass: string;

beforeAll(async () => {
  erp = await startErpFixture('erp-sync-products', { tax_classes: { '17': 'ext:PDV17' } });
  taxClass = ok<{ id: string }>(
    await erp.post('/tax-class', { name: 'PDV 17', external_reference: 'PDV17' }),
    201,
  ).id;
  ok(
    await erp.push({
      dataset: 'kategorije',
      podaci: [{ sifra: '10', naziv: 'Obuća', podkategorije: [{ sifra: '01', naziv: 'Patike' }] }],
    }),
  );
  category = ok<{ id: string }>(await erp.get('/category/ext:10%2F01')).id;
}, 240_000);

afterAll(async () => {
  await erp.app.stop();
});

const article = (sifra: string, extra: Json = {}) => ({
  sifra,
  naziv: `Artikal ${sifra}`,
  aktivan: true,
  barkodovi: ['4006381333931'],
  jedinica_mjere: 'KOM',
  kategorija_sifra: '10',
  podkategorija_sifra: '01',
  pdv_procenat: 17,
  tezina_neto: 0.4,
  tezina_bruto: 0.55,
  opis: 'Prvi red\nDrugi <red>',
  stari_web_id: 77,
  ...extra,
});

const push = async (...podaci: Json[]) =>
  ok<PushBody>(await erp.push({ dataset: 'artikli', podaci }));

const productOf = async (sku: string) => ok<ProductBody>(await erp.get(`/product/ext:${sku}`));

describe('artikli', () => {
  it('creates a draft product with its variant, listing, category and tax class (AC-10)', async () => {
    const result = await push(article('20001'));
    expect(result).toMatchObject({ received: 1, applied: 1, rejected: 0, results: [] });

    const product = await productOf('20001');
    expect(product).toMatchObject({
      name: 'Artikal 20001',
      status: 'draft',
      external_reference: '20001',
      primary_category: category,
      tax_class: taxClass,
      metadata: { erp: { unit: 'KOM', barcodes: ['4006381333931'] } },
    });
    expect(product.description_plaintext).toContain('Drugi <red>');
    expect(product.channel_listings).toMatchObject([
      { channel: erp.channel.id, is_published: false },
    ]);
    expect(product.variants).toMatchObject([{ sku: '20001', gtin: '4006381333931' }]);
    expect(Number(product.variants[0]?.weight_grams)).toBe(550);

    expect(await push(article('20001'))).toMatchObject({ applied: 0, unchanged: 1 });
  });

  it('does not create a new inactive article (AC-11)', async () => {
    const result = await push(article('20002', { aktivan: false }));
    expect(result).toMatchObject({ applied: 0, unchanged: 1, rejected: 0 });
    expect(result.results).toEqual([
      { index: 0, key: '20002', status: 'warning', code: 'INACTIVE_NOT_CREATED' },
    ]);
    expect((await erp.get('/product/ext:20002')).status).toBe(404);
  });

  it('updates only the listed fields and never the description (AC-12)', async () => {
    await push(article('20003'));
    expect(await push(article('20003', { naziv: 'Novo ime', opis: 'Drugi opis' }))).toMatchObject({
      applied: 1,
    });
    const renamed = await productOf('20003');
    expect(renamed.name).toBe('Novo ime');
    expect(renamed.description_plaintext).toContain('Prvi red');

    const connection = ok<{ version: number; settings: { erp_sync: Json } }>(
      await erp.get(`/integration-connection/${erp.connection.id}`),
    );
    const withFields = async (fields: string[] | undefined) => {
      ok(
        await erp.app.call(erp.admin, 'PATCH', `/integration-connection/${erp.connection.id}`, {
          settings: {
            erp_sync: { ...connection.settings.erp_sync, product_update_fields: fields },
          },
        }),
      );
    };
    await withFields(['category', 'barcode', 'weight', 'tax_class', 'active']);
    expect(await push(article('20003', { naziv: 'Treće ime' }))).toMatchObject({ unchanged: 1 });
    expect((await productOf('20003')).name).toBe('Novo ime');
    await withFields(undefined);
  });

  it('archives a published product and does not publish it again (AC-13)', async () => {
    await push(article('20004'));
    const draft = await productOf('20004');
    ok(await erp.post(`/product/${draft.id}/activate`));

    expect(await push(article('20004', { aktivan: false }))).toMatchObject({ applied: 1 });
    expect((await productOf('20004')).status).toBe('archived');

    expect(await push(article('20004'))).toMatchObject({ unchanged: 1, rejected: 0 });
    const after = await productOf('20004');
    expect(after.status).toBe('archived');
    expect(after.channel_listings[0]?.is_published).toBe(false);
  });

  it('applies what it can and reports the rest (AC-14)', async () => {
    const result = await push(
      article('20005', { kategorija_sifra: '99', pdv_procenat: 8, barkodovi: ['123'] }),
      { naziv: 'Bez šifre', aktivan: true },
      article('20006'),
    );
    expect(result).toMatchObject({ received: 3, applied: 2, rejected: 1 });
    expect(result.results).toEqual([
      { index: 0, key: '20005', status: 'warning', code: 'UNKNOWN_CATEGORY' },
      { index: 0, key: '20005', status: 'warning', code: 'UNKNOWN_TAX_CLASS' },
      { index: 0, key: '20005', status: 'warning', code: 'INVALID_BARCODE' },
      { index: 1, key: '#1', status: 'rejected', code: 'INVALID_RECORD', field: 'sifra' },
    ]);
    expect(await productOf('20005')).toMatchObject({ primary_category: null, tax_class: null });
    expect((await productOf('20006')).status).toBe('draft');
  });
});
