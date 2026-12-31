import { closeDatabase, configureDatabase, db, runInScope, schema, sql } from '@commerce/db';
import { mintSecretKey } from './secret-key.js';

// Secret keys that connect the shops of an installation: until the dashboard has its API keys page
// (F04.24), this is the only way to the first key of a store. Prints the JSON that web-shop-app's
// setup scripts read. A rerun ends the keys it made before.

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set.`);
  return value;
}

const KEY_NAME = 'shop-setup';
const organization = required('ORGANIZATION');
const slugs = required('STORES')
  .split(',')
  .map((slug) => slug.trim())
  .filter((slug) => slug !== '');
const domain = required('PLATFORM_DOMAIN').toLowerCase();
const pepper = { id: process.env['API_KEY_PEPPER_ID'] ?? 'v1', secret: required('API_KEY_PEPPER') };

configureDatabase({ appUrl: required('DATABASE_URL_APP'), applicationName: 'store-key' });
try {
  const [found] = await runInScope({ kind: 'platform' }, () =>
    db
      .select({ id: schema.organization.id })
      .from(schema.organization)
      .where(sql`${schema.organization.slug} = ${organization}`)
      .limit(1),
  );
  if (!found) throw new Error(`There is no organization ${organization}.`);
  const organizationId = found.id;
  const stores = [];
  for (const slug of slugs) {
    const [store] = await runInScope({ kind: 'organization', organizationId }, () =>
      db
        .select({ id: schema.store.id })
        .from(schema.store)
        .where(sql`${schema.store.slug} = ${slug} and ${schema.store.status} <> 'deleted'`)
        .limit(1),
    );
    if (!store) throw new Error(`There is no store ${slug}.`);
    const key = await mintSecretKey({
      organizationId,
      storeId: store.id,
      name: KEY_NAME,
      description: 'Sets up the shop of this store',
      createdBy: { type: 'system', id: null },
      pepper,
    });
    stores.push({
      slug,
      api_url: `https://${key.hostLabel}.api.${domain}`,
      secret_key: key.secretKey,
    });
  }
  console.log(JSON.stringify({ stores }, null, 2));
} finally {
  await closeDatabase();
}
