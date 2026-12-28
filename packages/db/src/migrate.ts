import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

// Applies the migrations of a release (06 TN-01) where drizzle-kit is not installed: the backend
// image. Same journal and table as `pnpm db:migrate`.

const url = process.env['DATABASE_URL_OWNER'];
if (!url) throw new Error('DATABASE_URL_OWNER is not set.');
const client = new pg.Client({ connectionString: url, application_name: 'migrate' });
await client.connect();
try {
  // Two deploys at once: the second waits here and then finds nothing left to do.
  await client.query(`select pg_advisory_lock(hashtext('commerce.migrate'))`);
  await migrate(drizzle(client), {
    migrationsFolder: fileURLToPath(new URL('../migrations', import.meta.url)),
  });
  console.log('Migrations are up to date.');
} finally {
  await client.end();
}
