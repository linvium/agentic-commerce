import type { OperationContext } from '../gateway/handlers.js';

/** §8.19: personal data is shown only to who holds `developer_logs:read_payloads` and `customers:read`. */
export function canSeePii(context: OperationContext): boolean {
  const held = context.principal.permissions;
  return held.has('developer_logs:read_payloads') && held.has('customers:read');
}
