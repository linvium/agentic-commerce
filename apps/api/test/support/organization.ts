import { db, runInScope, schema } from '@commerce/db';

/** The organization row of a test that makes up its ids: the audit log is written in its region. */
export async function seedOrganization(id: string, slug: string): Promise<void> {
  await runInScope({ kind: 'platform' }, () =>
    db.insert(schema.organization).values({
      id,
      name: 'Org',
      slug,
      primary_email: 'o@example.com',
      default_region_code: 'eu-central',
      home_region_code: 'eu-central',
    }),
  );
}
