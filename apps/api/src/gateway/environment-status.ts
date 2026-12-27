import { ApiError } from '@commerce/contracts';
import type { Principal, ResolvedEnvironment } from './ports.js';

/** How long a client should wait before asking an environment in maintenance again. */
const MAINTENANCE_RETRY_AFTER_SECONDS = 300;

/**
 * BR-F04-14/15: only an active environment serves requests. In maintenance, staff who may change
 * environments still work in the dashboard; everyone else is told to come back (503).
 */
export function assertEnvironmentOpen(
  environment: ResolvedEnvironment,
  principal: Principal,
): void {
  if (environment.status === 'active') return;
  if (environment.status !== 'maintenance') {
    throw new ApiError({
      code: 'ENVIRONMENT_UNAVAILABLE',
      details: { status: environment.status },
    });
  }
  if (principal.dashboardSession && principal.permissions.has('org.environments:write')) return;
  throw new ApiError(
    { code: 'MAINTENANCE', details: { retry_after: MAINTENANCE_RETRY_AFTER_SECONDS } },
    { headers: { 'Retry-After': String(MAINTENANCE_RETRY_AFTER_SECONDS) } },
  );
}
