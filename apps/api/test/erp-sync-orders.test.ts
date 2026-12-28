import { decodePublicId } from '@commerce/contracts';
import { db, eq, schema, sql } from '@commerce/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Json } from './support/catalog-app.js';
import { startOrderShop } from './support/erp-sync-orders.js';
import { ok, startErpFixture, type ErpFixture, type PushBody } from './support/erp-sync.js';

/** F24 addendum, slice F24.22: AC-19…AC-23. */

type Document = {
  dataset: string;
  izvezeno: string;
  broj_zapisa: number;
  ima_jos: boolean;
  podaci: (Json & {
    broj: string;
    stavke: Record<string, unknown>[];
    kupac: Record<string, unknown>;
  })[];
};

let erp: ErpFixture;
let shop: Awaited<ReturnType<typeof startOrderShop>>;
let variant: string;

beforeAll(async () => {
  erp = await startErpFixture('erp-sync-orders', {
    payment_codes: { cash_on_delivery: 'POVZ' },
  });
  shop = await startOrderShop(erp);
  variant = await shop.article('40001', 85);
}, 240_000);

afterAll(async () => {
  await erp.app.stop();
});

const pull = async (limit?: number) =>
  ok<Document>(
    await erp.get(`/erp-sync/orders${limit ? `?limit=${String(limit)}` : ''}`, erp.erpKey),
  );

const numbers = async () => (await pull()).podaci.map((order) => order.broj);

const ack = async (...podaci: Json[]) =>
  ok<PushBody>(await erp.push({ dataset: 'narudzbe_preuzete', podaci }));

describe('pull of orders', () => {
  it('renders a cash-on-delivery order for Pantheon (AC-19)', async () => {
    const order = await shop.order(variant);
    const document = await pull();

    expect(document).toMatchObject({ dataset: 'narudzbe', broj_zapisa: 1, ima_jos: false });
    expect(document.izvezeno).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/);
    const address = {
      ime: 'Test',
      prezime: 'Kupac',
      firma: null,
      ulica: 'Testna ulica 1',
      postanski_broj: '78000',
      grad: 'Banja Luka',
      drzava: 'BA',
      telefon: '+38765000001',
    };
    expect(document.podaci[0]).toMatchObject({
      broj: order.number,
      id: order.id,
      status: 'nova',
      valuta: 'BAM',
      nacin_placanja: 'POVZ',
      placeno: false,
      kupac: { vrsta: 'fizicko_lice', email: 'kupac1@example.com', pricelist_cid: 0 },
      adresa_dostave: address,
      adresa_racuna: address,
      stavke: [
        {
          rb: 1,
          sifra: '40001',
          naziv: 'Artikal 40001',
          kolicina: 1,
          cijena_bez_pdv: '72.6496',
          rabat_procenat: '0.00',
          cijena_sa_rabatom_bez_pdv: '72.6496',
          pdv_procenat: '17',
          iznos_sa_pdv: '85.00',
        },
      ],
      postarina: { sifra: 'TRO_POSTARINA', iznos_bez_pdv: '5.9829', iznos_sa_pdv: '7.00' },
      ukupno_sa_pdv: '92.00',
    });
    // The same order comes again until it is acknowledged.
    expect(await numbers()).toContain(order.number);

    const runs = ok<{ items: { direction: string; dataset: string; received: number }[] }>(
      await erp.get('/erp-sync-run?first=1'),
    );
    expect(runs.items[0]).toMatchObject({ direction: 'pull', dataset: 'orders', received: 1 });
    await ack({ broj: order.number, pantheon_broj: 'PA-1' });
  });

  it('shows a line discount (AC-20)', async () => {
    const dear = await shop.article('40002', 117);
    const order = await shop.order(dear, { discount: '10' });
    const [line] = (await pull()).podaci.find((o) => o.broj === order.number)?.stavke ?? [];
    expect(line).toMatchObject({
      cijena_bez_pdv: '100.0000',
      rabat_procenat: '10.00',
      cijena_sa_rabatom_bez_pdv: '90.0000',
    });
    await ack({ broj: order.number, pantheon_broj: 'PA-2' });
  });

  it('drops an acknowledged order, once (AC-21)', async () => {
    const order = await shop.order(variant);
    const record = { broj: order.number, pantheon_broj: 'PA-3' };
    expect(await ack(record)).toMatchObject({ applied: 1, rejected: 0 });
    expect(await numbers()).not.toContain(order.number);
    expect((await shop.read(order.id)).external_reference).toBe('PA-3');
    expect(await ack(record)).toMatchObject({ applied: 0, unchanged: 1 });

    const result = await ack(
      { broj: order.number, pantheon_broj: 'PA-4' },
      { broj: '999999', pantheon_broj: 'PA-5' },
    );
    expect(result.results).toEqual([
      {
        index: 0,
        key: order.number,
        status: 'rejected',
        code: 'ORDER_ALREADY_ACKNOWLEDGED',
        details: { current: 'PA-3' },
      },
      { index: 1, key: '999999', status: 'rejected', code: 'UNKNOWN_ORDER' },
    ]);
  });

  it('keeps back orders that are not ready (AC-22)', async () => {
    const draft = ok<{ id: string }>(
      await erp.post('/draft-order', {
        channel_id: erp.channel.id,
        lines: [{ variant_id: variant, quantity: 1 }],
      }),
      201,
    );
    const cancelled = await shop.order(variant, { payment: 'none' });
    ok(
      await erp.post(`/order/${cancelled.id}/cancel`, {
        reason: 'customer_request',
        notify_customer: false,
        refund: 'none',
      }),
    );
    const expired = await shop.order(variant, { payment: 'none' });
    const waiting = await shop.order(variant);
    await erp.app.inEnvironment(async () => {
      const uuid = (id: string) => decodePublicId('ord', id) ?? '';
      await db
        .update(schema.salesOrder)
        .set({ status: 'expired' })
        .where(eq(schema.salesOrder.id, uuid(expired.id)));
      // An online payment the shopper has not finished.
      await db
        .update(schema.salesOrder)
        .set({ authorize_status: 'none', charge_status: 'none' })
        .where(eq(schema.salesOrder.id, uuid(waiting.id)));
      await db.execute(
        sql`update payment_transaction set method_type = 'card' where order_id = ${uuid(waiting.id)}::uuid`,
      );
    });

    const pulled = await pull();
    expect(pulled.podaci.map((order) => order.broj)).toEqual([]);
    expect(pulled.podaci.map((order) => order['id'])).not.toContain(draft.id);
  });

  it('returns the oldest first and says when there are more (AC-23)', async () => {
    const first = await shop.order(variant);
    await shop.order(variant);
    const document = await pull(1);
    expect(document).toMatchObject({ broj_zapisa: 1, ima_jos: true });
    expect(document.podaci[0]?.broj).toBe(first.number);
  });
});
