import { generateSlug } from '@commerce/contracts';
import { closeDatabase, configureDatabase, db, runInScope, sql } from '@commerce/db';
import { DatabaseAuditWriter } from '../audit/writer.js';
import { ProvisioningEngine } from '../environments/engine.js';
import { UnlimitedPlan } from '../environments/ports.js';
import { defaultProviders } from '../environments/providers.js';
import { createStore } from '../environments/service.js';
import { createOwnedOrganization, seedDevUser } from './dev-seed.js';

// The first staff user of a new installation, with their organization and its stores: until the
// platform can send email, nobody can confirm an address and sign up, and the dashboard has no
// pages yet that create an organization or a store (US-F02-01). Runs once.

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set.`);
  return value;
}

const email = required('FIRST_USER_EMAIL').toLowerCase();
const password = required('FIRST_USER_PASSWORD');
const fullName = required('FIRST_USER_NAME');
const organization = required('FIRST_ORGANIZATION');
const slug = await generateSlug(organization, 'organization', () => false);
const stores = await Promise.all(
  required('FIRST_STORES')
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '')
    .map(async (name) => ({ name, slug: await generateSlug(name, 'store', () => false) })),
);
if (new Set(stores.map((store) => store.slug)).size !== stores.length) {
  throw new Error('FIRST_STORES needs a different name for every store.');
}
if (password.length < 12) throw new Error('FIRST_USER_PASSWORD needs at least 12 characters.');

configureDatabase({
  appUrl: required('DATABASE_URL_APP'),
  platformUrl: required('DATABASE_URL_PLATFORM'),
  applicationName: 'first-user',
});
try {
  const users = await runInScope({ kind: 'platform' }, () =>
    db.execute(sql`select 1 from user_account limit 1`),
  );
  if (users.rows.length > 0) throw new Error('There is already a user; nothing was changed.');
  const { userId } = await seedDevUser({ email, password, fullName });
  const organizationId = await runInScope({ kind: 'platform' }, () =>
    createOwnedOrganization(userId, { name: organization, slug }),
  );
  console.log(`Created ${email} and the organization ${organization} (/o/${slug}).`);

  const audit = new DatabaseAuditWriter();
  for (const store of stores) {
    await runInScope({ kind: 'organization', organizationId }, () =>
      createStore(
        { audit, limits: new UnlimitedPlan() },
        {
          organizationId,
          organizationStatus: 'active',
          defaultRegionCode: 'eu-central',
          ...store,
          withSandbox: true,
        },
        { actor: { type: 'user', id: userId }, requestId: 'first-user' },
      ),
    );
  }
  await new ProvisioningEngine({ providers: defaultProviders(), audit }).runDue();
  console.log(`Created the stores ${stores.map((store) => store.slug).join(', ')}.`);
} finally {
  await closeDatabase();
}
