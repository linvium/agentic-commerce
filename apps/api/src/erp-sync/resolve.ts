import {
  ApiError,
  encodePublicId,
  erpSyncError,
  integrationConnectionGet,
  type IntegrationConnection,
} from '@commerce/contracts';
import { and, db, eq, schema } from '@commerce/db';
import { environmentOf } from '../attributes/support.js';
import type { OperationContext } from '../gateway/handlers.js';
import { invoke } from '../gateway/invoke.js';
import type { ErpSyncRuntime } from './ports.js';
import type { ErpProfile } from './profiles/profile.js';

export type ResolvedConnection = {
  /** The connection's raw uuid. */
  id: string;
  connection: IntegrationConnection;
  profile: ErpProfile;
};

/** §4 steps 1–3: the calling key → its binding → an active connection → the ERP profile. */
export async function resolveCaller(
  runtime: ErpSyncRuntime,
  context: OperationContext,
): Promise<ResolvedConnection> {
  const environment = environmentOf(context);
  const actor = context.principal.actor;
  if (actor.type !== 'api_key' || actor.id === null) throw erpSyncError('ERP_SYNC_NOT_BOUND');
  const [binding] = await db
    .select()
    .from(schema.erpSyncBinding)
    .where(
      and(
        eq(schema.erpSyncBinding.environment_id, environment.id),
        eq(schema.erpSyncBinding.api_key_id, actor.id),
      ),
    )
    .limit(1);
  if (!binding) throw erpSyncError('ERP_SYNC_NOT_BOUND');
  let connection: IntegrationConnection;
  try {
    connection = await invoke(
      runtime.handlers,
      integrationConnectionGet,
      { id: encodePublicId('con', binding.connection_id) },
      context,
    );
  } catch (error) {
    if (error instanceof ApiError && error.items[0]?.code === 'NOT_FOUND') {
      throw erpSyncError('ERP_SYNC_CONNECTION_INACTIVE');
    }
    throw error;
  }
  if (connection.status !== 'active' || connection.deleted_at !== null) {
    throw erpSyncError('ERP_SYNC_CONNECTION_INACTIVE');
  }
  const profile = runtime.profiles.get(connection.definition_key);
  if (!profile) throw erpSyncError('ERP_SYNC_PROFILE_UNKNOWN');
  return { id: binding.connection_id, connection, profile };
}
