import { PERMISSION_CATALOG } from '@commerce/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { insertOrder } from '../src/orders/create.js';
import { ordId } from '../src/orders/support.js';
import { errorOf, startCatalogApp, type CatalogApp, type Json } from './support/catalog-app.js';
import { numbering, ok } from './support/order-fixtures.js';

/**
 * F22.11 `admin_search.query`: one search over the lists of the modules. AC-F22-22 (an order of a
 * channel the caller may not see), exact numbers first (AC-F25-10), permissions per kind, ids, and
 * what the lists themselves now find: names without accents, phones as people type them.
 */

type Item = Json & { id: string; title: string; matched: string; url_path: string };
type Group = { entity_type: string; items: Item[]; has_more: boolean };

let app: CatalogApp;
let staff: string;
let ba: { uuid: string; id: string };
let hr: { uuid: string; id: string };
let order: { id: string; number: string };
let customerId: string;
let productId: string;

const deps = { numbering: { numbering: () => Promise.resolve(numbering) }, now: () => new Date() };

const search = async (q: string, token = staff, more = '') =>
  ok<{ groups: Group[] }>(
    await app.call(token, 'GET', `/admin-search?q=${encodeURIComponent(q)}${more}`),
  ).groups;
const kinds = (groups: Group[]) => groups.map((group) => group.entity_type);
const itemsOf = (groups: Group[], type: string) =>
  groups.find((group) => group.entity_type === type)?.items ?? [];

async function place(channel: { uuid: string }, extra: { phone?: string; email?: string } = {}) {
  const address = {
    first_name: 'Željko',
    last_name: 'Petrović',
    street_address_1: 'Fejićeva 1',
    city: 'Mostar',
    postal_code: '88000',
    country: 'BA',
  };
  const placed = await app.inEnvironment(() =>
    insertOrder(
      deps,
      {
        requestId: 'req_test',
        principal: { actor: { type: 'system', id: null } },
        environmentId: app.env.id,
        environmentKind: 'production',
      },
      {
        channelId: channel.uuid,
        channelCode: 'BA',
        currency: 'BAM',
        customerEmail: extra.email ?? 'zeljko@example.com',
        ...(extra.phone ? { customerPhone: extra.phone } : {}),
        billingAddress: address,
        shippingAddress: address,
        shippingNet: '0',
        shippingGross: '0',
        shippingMethodName: 'Courier',
        lines: [
          {
            productName: 'Whey',
            variantName: 'Vanilla',
            sku: 'ORDERED-1',
            quantity: 1,
            unitPriceNet: '42.7350',
            unitPriceGross: '50.0000',
            taxRate: '17',
          },
        ],
      },
    ),
  );
  return { id: ordId(placed.id), number: placed.number as string };
}

beforeAll(async () => {
  app = await startCatalogApp({ slug: 'admin-search', orders: deps });
  staff = await app.seedKey(
    PERMISSION_CATALOG.filter((each) => each.scope === 'environment').map((each) => each.code),
  );
  ba = await app.seedChannel('BA', 'BAM');
  hr = await app.seedChannel('HR', 'BAM');
  order = await place(ba, { phone: '+38761123456' });
  customerId = ok<{ id: string }>(
    await app.call(staff, 'POST', '/customer', {
      email: 'amra@example.com',
      first_name: 'Amra',
      last_name: 'Hadžić',
      phone: '+38762555444',
    }),
    201,
  ).id;
  const type = ok<{ id: string }>(
    await app.call(staff, 'POST', '/product-type', {
      name: 'Supplement',
      kind: 'standard',
      has_variants: false,
    }),
    201,
  );
  productId = ok<{ id: string }>(
    await app.call(staff, 'POST', '/product', {
      product_type: type.id,
      name: 'Kreatin čisti',
      variants: [{ sku: 'KREA-300' }],
    }),
    201,
  ).id;
}, 120_000);
afterAll(() => app.stop());

describe('F22.11 admin search', () => {
  it('AC-F22-22: finds an order by its number, and nothing for a caller of another channel', async () => {
    const [first] = await search(`#${order.number}`);
    expect(first).toMatchObject({
      entity_type: 'order',
      items: [
        {
          id: order.id,
          title: `#${order.number}`,
          matched: 'identifier',
          amount: { currency: 'BAM' },
          url_path: `/orders/${order.id}`,
        },
      ],
    });
    const other = await app.seedKey(['dashboard:read', 'orders:read'], [hr.uuid]);
    expect(await search(`#${order.number}`, other)).toEqual([]);
    expect(await search('zeljko@example.com', other)).toEqual([]);
    expect(await search(order.id, other)).toEqual([]);
  });

  it('AC-F25-10: puts the exact number before orders that only contain it', async () => {
    await place(ba, { email: `x${order.number}@example.com` });
    const [first] = await search(order.number);
    expect(first?.items.map((item) => item.matched)).toEqual(['identifier', 'text']);
    expect(first?.items[0]?.id).toBe(order.id);
  });

  it('answers only the kinds the caller may read, and only those asked for', async () => {
    const products = await app.seedKey(['dashboard:read', 'products:read']);
    expect(kinds(await search('amra@example.com', products))).toEqual([]);
    expect(itemsOf(await search('KREATIN CISTI', products), 'product')).toMatchObject([
      { id: productId, title: 'Kreatin čisti', matched: 'text' },
    ]);
    expect(await search('kreatin', staff, '&types=order,customer')).toEqual([]);

    const outsider = await app.seedKey(['products:read']);
    expect(errorOf(await app.call(outsider, 'GET', '/admin-search?q=kreatin'))?.code).toBe(
      'PERMISSION_DENIED',
    );
  });

  it('finds a customer by email, by name without accents and by a phone as it is typed', async () => {
    for (const q of ['amra@example.com', 'AMRA HADZIC', '062 555-444', '+387 62 555 444']) {
      expect(itemsOf(await search(q), 'customer'), q).toMatchObject([
        { id: customerId, title: 'Amra Hadžić', url_path: `/customers/${customerId}` },
      ]);
    }
    expect((await search('amra@example.com'))[0]).toMatchObject({
      entity_type: 'customer',
      items: [{ matched: 'identifier' }],
    });
  });

  it('finds an order by the name on it, the phone and an SKU', async () => {
    for (const q of ['petrovic', 'željko petrović', '061/123-456', 'ordered-1', 'mostar']) {
      const found = itemsOf(await search(q), 'order').map((item) => item.id);
      expect(found, q).toContain(order.id);
    }
  });

  it('finds a variant by its code, not by the name of its product', async () => {
    expect(itemsOf(await search('krea-300'), 'variant')).toMatchObject([
      { subtitle: 'KREA-300', matched: 'identifier' },
    ]);
    expect(kinds(await search('kreatin'))).not.toContain('variant');
  });

  it('opens a pasted id, and answers nothing for one that does not exist', async () => {
    expect(await search(customerId)).toMatchObject([
      { entity_type: 'customer', items: [{ id: customerId, matched: 'identifier' }] },
    ]);
    expect(await search(productId)).toMatchObject([
      { entity_type: 'product', items: [{ id: productId }] },
    ]);
    expect(await search(`${customerId.slice(0, -4)}zzzz`)).toEqual([]);
  });

  it('says when a kind has more, and takes wildcards literally', async () => {
    const [orders] = await search('zeljko', staff, '&types=order&limit_per_type=1');
    expect(orders).toMatchObject({ has_more: true });
    expect(orders?.items).toHaveLength(1);
    expect(await search('%')).toEqual([]);
    expect(await search('_')).toEqual([]);
  });
});
