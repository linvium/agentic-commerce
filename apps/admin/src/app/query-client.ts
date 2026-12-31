import { ApiRequestError } from '@commerce/api-client';
import { QueryClient } from '@tanstack/react-query';

/** A failure that can pass by itself: no answer, a server error or too many requests. */
export function isTransient(error: unknown): boolean {
  if (!(error instanceof ApiRequestError)) return true;
  // A closed shop opens when someone opens it, not on the next try.
  if (error.code === 'MAINTENANCE') return false;
  return error.status >= 500 || error.status === 429;
}

/** A refusal is shown at once; only a failure that can pass is tried again. */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: (count, error) => count < 2 && isTransient(error) } },
  });
}
