import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Json } from './support/catalog-app.js';
import { startOrderShop } from './support/erp-sync-orders.js';
import { ok, startErpFixture, type ErpFixture, type PushBody } from './support/erp-sync.js';

/** F24 addendum, slice F24.23: AC-24…AC-26. */

let erp: ErpFixture;
let shop: Awaited<ReturnType<typeof startOrderShop>>;
let variant: string;

beforeAll(async () => {
  erp = await startErpFixture('erp-sync-statuses', {});
  shop = await startOrderShop(erp);
  variant = await shop.article('50001', 85);
}, 240_000);

afterAll(async () => {
  await erp.app.stop();
});

const allocated = async () =>
  ok<{ items: { quantity_allocated: number }[] }>(await erp.get('/stock?first=1')).items[0]
    ?.quantity_allocated;

const push = async (...podaci: Json[]) =>
  ok<PushBody>(await erp.push({ dataset: 'narudzbe_status', podaci }));

describe('order statuses from the ERP', () => {
  it('cancels an unfulfilled order and releases its stock (AC-24)', async () => {
    const order = await shop.order(variant);
    expect(await allocated()).toBe(1);
    const record = { broj: order.number, status: 'otkazana', napomena: 'Kupac odustao' };

    expect(await push(record)).toMatchObject({ applied: 1, rejected: 0 });
    const after = await shop.read(order.id);
    expect(after.status).toBe('cancelled');
    expect(await allocated()).toBe(0);
    expect(await push(record)).toMatchObject({ applied: 0, unchanged: 1 });
  });

  it('ships an order with its tracking number (AC-25)', async () => {
    const order = await shop.order(variant);
    ok<PushBody>(
      await erp.push({
        dataset: 'narudzbe_preuzete',
        podaci: [{ broj: order.number, pantheon_broj: 'PA-10' }],
      }),
    );
    // Found by the ERP's own number once acknowledged.
    const record = { broj: 'PA-10', status: 'poslana', broj_posiljke: 'BH-123', kurir: 'BH Pošta' };

    expect(await push(record)).toMatchObject({ applied: 1, rejected: 0 });
    const after = await shop.read(order.id);
    expect(after.status).toBe('fulfilled');
    expect(after.fulfillments).toMatchObject([{ status: 'shipped', tracking_number: 'BH-123' }]);
    expect(await push(record)).toMatchObject({ applied: 0, unchanged: 1 });

    expect(await push({ ...record, broj_posiljke: 'BH-124' })).toMatchObject({ applied: 1 });
    expect((await shop.read(order.id)).fulfillments[0]?.tracking_number).toBe('BH-124');
  });

  it('refuses to cancel a shipped order and applies the rest (AC-26)', async () => {
    const shipped = await shop.order(variant);
    await push({ broj: shipped.number, status: 'poslana' });
    const open = await shop.order(variant);

    const result = await push(
      { broj: shipped.number, status: 'otkazana' },
      { broj: '999999', status: 'poslana' },
      { broj: open.number, status: 'otkazana' },
    );
    expect(result).toMatchObject({ applied: 1, rejected: 2 });
    expect(result.results).toEqual([
      {
        index: 0,
        key: shipped.number,
        status: 'rejected',
        code: 'ORDER_STATE',
        details: { code: 'ORDER_HAS_FULFILLMENTS' },
      },
      { index: 1, key: '999999', status: 'rejected', code: 'UNKNOWN_ORDER' },
    ]);
    expect((await shop.read(open.id)).status).toBe('cancelled');
  });
});
