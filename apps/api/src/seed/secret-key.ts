import { db, newId, runInScope, schema, sql } from '@commerce/db';
import { generateToken, hashToken } from '../api-keys/token.js';

export type SecretKeyInput = {
  organizationId: string;
  storeId: string;
  /** Marks the key: a rerun revokes the active one with this name. */
  name: string;
  description: string;
  createdBy: { type: 'user' | 'system'; id: string | null };
  pepper: { id: string; secret: string };
};

export type StoreSecretKey = {
  environmentId: string;
  /** `{slug}.{region}` of the environment host `{slug}.{region}.api.{platform}`. */
  hostLabel: string;
  secretKey: string;
};

/** A new secret key of the store's production environment; the previous one of that name ends. */
export function mintSecretKey(input: SecretKeyInput): Promise<StoreSecretKey> {
  const { organizationId, storeId } = input;
  return runInScope({ kind: 'organization', organizationId }, async () => {
    const [environment] = await db
      .select()
      .from(schema.environment)
      .where(
        sql`${schema.environment.store_id} = ${storeId} and ${schema.environment.type} = 'production'`,
      )
      .limit(1);
    if (!environment) throw new Error('The store has no production environment.');
    if (environment.status !== 'active') {
      throw new Error(`Environment ${environment.slug} is ${environment.status}, not active.`);
    }
    await db
      .update(schema.apiKey)
      .set({ status: 'revoked', revoked_at: new Date() })
      .where(
        sql`${schema.apiKey.environment_id} = ${environment.id} and ${schema.apiKey.name} = ${input.name} and ${schema.apiKey.status} <> 'revoked'`,
      );
    const generated = generateToken('secret', 'live');
    await db.insert(schema.apiKey).values({
      id: newId(),
      organization_id: organizationId,
      store_id: storeId,
      environment_id: environment.id,
      kind: 'secret',
      mode: 'live',
      name: input.name,
      description: input.description,
      token_prefix: 'sk_live_',
      token_hint: generated.hint,
      secret_hash: hashToken(generated.token, input.pepper.secret),
      hash_key_id: input.pepper.id,
      created_by_type: input.createdBy.type,
      created_by_id: input.createdBy.id,
    });
    return {
      environmentId: environment.id,
      hostLabel: `${environment.slug}.${environment.region_code}`,
      secretKey: generated.token,
    };
  });
}
