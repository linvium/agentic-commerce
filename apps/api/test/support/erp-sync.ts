import { randomUUID } from 'node:crypto';
import { encodePublicId } from '@commerce/contracts';
import { db, schema, sql } from '@commerce/db';
import { expect } from 'vitest';
import { hashToken } from '../../src/api-keys/token.js';
import { DEVELOPMENT_API_KEY_PEPPER } from '../../src/config.js';
import { DbEnvironmentLocales } from '../../src/channels/db-ports.js';
import { provisionStoreSettings } from '../../src/store-settings/provisioning.js';
import { startCatalogApp, uniqueName, type CatalogApp, type Json } from './catalog-app.js';

/**
 * An environment with a Pantheon connection, a key bound to it, a warehouse, a product type and a
 * channel. All codes, names and prices are invented (F24 addendum D8).
 */
export type ErpFixture = Awaited<ReturnType<typeof startErpFixture>>;

const ADMIN_PERMISSIONS = [
  'api_keys:read',
  'api_keys:write',
  'integrations:read',
  'integrations:write',
  'erp_sync:manage',
  'erp_sync:push',
  'warehouses:read',
  'warehouses:write',
  'inventory:read',
  'inventory:adjust',
  'products:read',
  'products:write',
  'products:publish',
  'taxes:read',
  'taxes:write',
  'channels:read',
  'product_types:read',
  'product_types:write',
  'attributes:read',
  'attributes:write',
  'categories:read',
  'categories:write',
  'price_lists:read',
  'price_lists:write',
  'customers:read',
  'customers:write',
  'customer_groups:read',
  'customer_groups:write',
  'shipping:read',
  'shipping:write',
  'channels:write',
  'draft_orders:read',
  'draft_orders:write',
  'draft_orders:complete',
  'discounts:apply_manual',
  'orders:read',
  'orders:write',
  'orders:cancel',
  'orders:fulfill',
  'payments:read',
  'payments:write',
  'payments:mark_as_paid',
];

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- the caller names the body shape
export const ok = <T>(result: { status: number; body: Json }, status = 200): T => {
  expect(result.status, JSON.stringify(result.body)).toBe(status);
  return result.body as unknown as T;
};

export const filter = (value: Json) => encodeURIComponent(JSON.stringify(value));

export type PushBody = {
  run_id: string;
  dataset: string;
  received: number;
  applied: number;
  unchanged: number;
  rejected: number;
  results: { index: number; key: string; status: string; code: string; field?: string }[];
};

export async function startErpFixture(slug: string, settings: Json = {}) {
  const app: CatalogApp = await startCatalogApp({ slug });
  const admin = await app.seedKey(ADMIN_PERMISSIONS);
  // A provisioned environment has its store settings: `channel.get` reads them.
  await app.inEnvironment(() =>
    provisionStoreSettings(
      { storeName: 'Example Shop', timezone: 'Europe/Sarajevo', regionCode: 'eu-central' },
      new DbEnvironmentLocales(),
    ),
  );
  const channel = await app.seedChannel('BA', 'BAM');
  const post = (url: string, body: Json = {}, token = admin) => app.call(token, 'POST', url, body);
  const get = (url: string, token = admin) => app.call(token, 'GET', url);

  const warehouse = ok<{ id: string }>(
    await post('/warehouse', {
      name: uniqueName('ERP warehouse'),
      external_reference: 'WH-ERP',
      address: { street_address_1: 'Testna ulica 1', city: 'Banja Luka', country: 'BA' },
    }),
    201,
  ).id;
  const productType = ok<{ id: string }>(
    await post('/product-type', { name: uniqueName('Article'), has_variants: true }),
    201,
  ).id;

  const connection = ok<{ id: string; status: string; version: number }>(
    await post('/integration-connection', {
      definition_key: 'pantheon',
      name: 'Pantheon',
      settings: {
        erp_sync: {
          channel: channel.id,
          warehouse: 'ext:WH-ERP',
          product_type: productType,
          ...settings,
        },
      },
    }),
    201,
  );
  expect(connection.status, JSON.stringify(connection)).toBe('active');

  async function keyIdOf(token: string): Promise<string> {
    const hash = hashToken(token, DEVELOPMENT_API_KEY_PEPPER);
    const [row] = await app.inEnvironment(() =>
      db
        .select({ id: schema.apiKey.id })
        .from(schema.apiKey)
        .where(sql`${schema.apiKey.secret_hash} = ${hash}`),
    );
    return encodePublicId('key', row?.id ?? randomUUID());
  }

  /** A restricted key with `permissions`, bound to the connection. */
  async function boundKey(permissions: string[]): Promise<string> {
    const token = await app.seedKey(permissions);
    ok(
      await post('/erp-sync-binding', {
        connection_id: connection.id,
        api_key_id: await keyIdOf(token),
      }),
      201,
    );
    return token;
  }

  const erpKey = await boundKey(['erp_sync:push', 'erp_sync:read']);
  const push = (body: Json, token = erpKey) => post('/erp-sync/push', body, token);

  /** A product with one variant of this SKU, as staff would create it. */
  async function product(sku: string): Promise<string> {
    const made = ok<{ variants: { id: string }[] }>(
      await post('/product', {
        product_type: productType,
        name: uniqueName('Item'),
        primary_category: encodePublicId('cat', randomUUID()),
        variants: [{ sku }],
      }),
      201,
    );
    return made.variants[0]?.id ?? '';
  }

  const stockOf = async (variantId: string) =>
    ok<{ items: { quantity_on_hand: number }[] }>(
      await get(
        `/stock?filter=${filter({ and: [{ variant_id: { eq: variantId } }, { warehouse_id: { eq: warehouse } }] })}`,
      ),
    ).items[0];

  return {
    app,
    admin,
    erpKey,
    channel,
    warehouse,
    productType,
    connection,
    post,
    get,
    push,
    keyIdOf,
    boundKey,
    product,
    stockOf,
  };
}
