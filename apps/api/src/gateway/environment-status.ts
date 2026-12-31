import { ApiError } from '@commerce/contracts';
import type { Principal, ResolvedEnvironment } from './ports.js';

/** How long a client should wait before asking again when nobody said when maintenance ends. */
const MAINTENANCE_RETRY_AFTER_SECONDS = 300;

/** The permission that keeps the dashboard open during maintenance (BR-F02-57). */
const keepsAccess = (environment: ResolvedEnvironment, principal: Principal): boolean =>
  principal.dashboardSession === true &&
  principal.permissions.has(
    environment.kind === 'production'
      ? 'org.environments:manage_production'
      : 'org.environments:write',
  );

/**
 * Files and the links in messages that were already sent work in maintenance too (BR-F02-57): the
 * pages for customers and staff show pictures, and an unsubscribe link must never fail.
 */
export const isServing = (status: string): boolean =>
  status === 'active' || status === 'maintenance';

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
  if (keepsAccess(environment, principal)) return;
  const { message = null, expectedEndAt = null } = environment.maintenance ?? {};
  const left = expectedEndAt ? Math.ceil((expectedEndAt.getTime() - Date.now()) / 1000) : 0;
  const retryAfter = left > 0 ? left : MAINTENANCE_RETRY_AFTER_SECONDS;
  throw new ApiError(
    {
      code: 'MAINTENANCE',
      details: {
        retry_after: retryAfter,
        message,
        expected_end_at: expectedEndAt?.toISOString() ?? null,
      },
    },
    { headers: { 'Retry-After': String(retryAfter) } },
  );
}
