import { db, eq, schema } from '@commerce/db';
import { provisionMedia } from '../../src/media/provisioning.js';
import { uniqueName, type Json } from './catalog-app.js';
import { ok, type ErpFixture, type PushBody } from './erp-sync.js';

/** Orders of a shop in Bosnia and Herzegovina, for the order slices of the ERP sync. */
export type Order = {
  id: string;
  number: string;
  status: string;
  external_reference: string | null;
  fulfillments: { status: string; tracking_number: string | null }[];
  lines: { quantity_allocated: number; quantity_fulfilled: number }[];
};

const ADDRESS = {
  first_name: 'Test',
  last_name: 'Kupac',
  street_address_1: 'Testna ulica 1',
  city: 'Banja Luka',
  postal_code: '78000',
  country: 'BA',
  phone: '+38765000001',
};

export async function startOrderShop(erp: ErpFixture) {
  const { app, post, channel } = erp;
  await app.inEnvironment(() => provisionMedia());
  await app.inEnvironment(async () => {
    await db
      .update(schema.channel)
      .set({ status: 'active' })
      .where(eq(schema.channel.id, channel.uuid));
    await db
      .insert(schema.channelCountry)
      .values({ environment_id: app.env.id, channel_id: channel.uuid, country_code: 'BA' });
  });
  // The seller is in Bosnia and Herzegovina, so a sale there is domestic.
  ok(await erp.app.call(erp.admin, 'PATCH', '/tax-configuration', { origin_country: 'BA' }));
  ok(
    await erp.app.call(erp.admin, 'PATCH', `/channel/${channel.id}/tax-config`, {
      prices_entered_with_tax: true,
      price_conversion: 'keep_amounts',
    }),
  );
  ok(
    await post('/tax-rate/upsert', {
      items: [{ tax_class_id: null, country_code: 'BA', rate: '17' }],
    }),
  );
  ok(
    await post('/channel-warehouse/assign', {
      channel_id: channel.id,
      warehouse_ids: [erp.warehouse],
    }),
  );
  const zone = ok<{ id: string }>(
    await post('/shipping-zone', {
      name: uniqueName('BiH'),
      countries: [{ country: 'BA' }],
      channel_ids: [channel.id],
      warehouse_ids: [erp.warehouse],
    }),
    201,
  );
  const method = ok<{ id: string }>(
    await post('/shipping-method', {
      shipping_zone_id: zone.id,
      name: uniqueName('Courier'),
      rate_type: 'flat',
      channel_listings: [{ channel_id: channel.id, price: '7.00' }],
    }),
    201,
  ).id;
  ok(
    await post('/payment-gateway', {
      name: 'Pouzeće',
      kind: 'manual',
      manual_settings: {
        method_type: 'cash_on_delivery',
        instructions_markdown: 'Platite kuriru pri preuzimanju.',
      },
    }),
    201,
  );
  ok<PushBody>(
    await erp.push({ dataset: 'kategorije', podaci: [{ sifra: '10', naziv: 'Obuća' }] }),
  );

  /** A sellable article with stock, as the ERP and staff make it. */
  async function article(sku: string, price: number, quantity = 50): Promise<string> {
    ok(
      await erp.push({
        dataset: 'artikli',
        podaci: [{ sifra: sku, naziv: `Artikal ${sku}`, aktivan: true, kategorija_sifra: '10' }],
      }),
    );
    const variant = ok<{ id: string; product_id: string }>(await erp.get(`/variant/sku:${sku}`));
    ok(await post(`/product/${variant.product_id}/activate`));
    ok(
      await erp.app.call(erp.admin, 'PATCH', `/product/${variant.product_id}`, {
        channel_listings: [
          {
            channel: channel.id,
            is_published: true,
            available_for_purchase_at: new Date(Date.now() - 60_000).toISOString(),
          },
        ],
      }),
    );
    ok(await erp.push({ dataset: 'cijene', podaci: [{ sifra: sku, mpc_sa_pdv: price }] }));
    ok(await erp.push({ dataset: 'zaliha', podaci: [{ sifra: sku, kolicina: quantity }] }));
    return variant.id;
  }

  /** A placed order, delivered by courier; `paid` chooses what the money did. */
  async function order(
    variantId: string,
    options: { discount?: string; payment?: 'cash_on_delivery' | 'none'; body?: Json } = {},
  ): Promise<Order> {
    let draft = ok<{ id: string; version: number; lines: { id: string }[] }>(
      await post('/draft-order', {
        channel_id: channel.id,
        customer_email: 'kupac1@example.com',
        billing_address: ADDRESS,
        shipping_address: ADDRESS,
        lines: [{ variant_id: variantId, quantity: 1 }],
        ...options.body,
      }),
      201,
    );
    if (options.discount) {
      ok(
        await post(`/draft-order/${draft.id}/manual-discount`, {
          scope: 'line',
          line_id: draft.lines[0]?.id,
          value_type: 'percentage',
          value: options.discount,
          reason: 'Akcija',
        }),
      );
    }
    ok(await post(`/draft-order/${draft.id}/delivery`, { option_id: method }));
    draft = ok(await erp.get(`/draft-order/${draft.id}`));
    const placed = ok<Order>(
      await post(`/draft-order/${draft.id}/complete`, { expected_version: draft.version }),
    );
    if (options.payment !== 'none') {
      const { totals } = ok<{ totals: { total: { gross: string } } }>(
        await erp.get(`/order/${placed.id}`),
      );
      ok(
        await post('/payment-transaction/create-manual', {
          order_id: placed.id,
          method_type: 'cash_on_delivery',
          amount: totals.total.gross,
          event_type: 'authorization_success',
          reason: 'Pouzećem',
        }),
      );
    }
    return ok<Order>(await erp.get(`/order/${placed.id}`));
  }

  const read = async (id: string) => ok<Order>(await erp.get(`/order/${id}`));

  return { article, order, read, address: ADDRESS };
}
