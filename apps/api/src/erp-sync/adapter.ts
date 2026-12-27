import type { Adapter } from '../integrations/adapters.js';

/**
 * The connector of an ERP that calls us (F24 addendum §5.4). There is nothing to reach, so the
 * framework's connection test and health check succeed and the connection can become active.
 */
export function pushOnlyAdapter(accountName: string): Adapter {
  return {
    call(method, context) {
      if (method === 'test_connection') {
        return Promise.resolve({
          ok: true,
          account: { id: context.connectionId, name: accountName },
          warnings: [],
        });
      }
      if (method === 'health_check') return Promise.resolve({ ok: true });
      return Promise.resolve({
        error: { code: 'UNSUPPORTED', message: 'This ERP calls the platform.', retryable: false },
      });
    },
  };
}
