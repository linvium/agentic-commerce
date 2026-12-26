import { ApiError } from '@commerce/contracts';
import type { OperationContext } from '../gateway/handlers.js';

/** The staff user behind the call; an API key has no inbox and no preferences. */
export function selfOf(context: OperationContext): string {
  const { type, id } = context.principal.actor;
  if (type !== 'user' || !id) {
    throw new ApiError({ code: 'PERMISSION_DENIED', details: { reason: 'staff_user_required' } });
  }
  return id;
}
