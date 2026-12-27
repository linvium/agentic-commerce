import type { AuditWriter } from '../audit/ports.js';
import { DatabaseAuditWriter } from '../audit/writer.js';
import type { OperationHandlers } from '../gateway/handlers.js';
import { defaultProfiles, type ErpProfileRegistry } from './profiles/registry.js';

export type ErpSyncDependencies = {
  audit: AuditWriter;
  profiles: ErpProfileRegistry;
  now: () => Date;
};

export type ErpSyncModuleOptions = Partial<ErpSyncDependencies>;

export function resolveErpSyncDependencies(
  options: ErpSyncModuleOptions = {},
): ErpSyncDependencies {
  return {
    audit: options.audit ?? new DatabaseAuditWriter(),
    profiles: options.profiles ?? defaultProfiles(),
    now: options.now ?? (() => new Date()),
  };
}

/** What the handlers and appliers work with: the dependencies and the owners' operations (D5). */
export type ErpSyncRuntime = ErpSyncDependencies & { handlers: OperationHandlers };
