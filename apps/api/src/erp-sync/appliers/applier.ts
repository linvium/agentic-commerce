import type { OperationContext } from '../../gateway/handlers.js';
import type { ErpSyncRuntime } from '../ports.js';
import type { ResolvedConnection } from '../resolve.js';
import type { ErpSyncSettings } from '../settings.js';

/** What an applier gets besides its batch. */
export type ApplierInput = {
  runtime: ErpSyncRuntime;
  /** The caller's context: everything a push changes is done by the ERP's API key (§10). */
  context: OperationContext;
  target: ResolvedConnection;
  settings: ErpSyncSettings;
};
