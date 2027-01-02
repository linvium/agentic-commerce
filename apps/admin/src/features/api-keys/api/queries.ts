import { operationQueryOptions, type ApiClientOptions } from '@commerce/api-client';
import { apiKeyGet, apiRequestLogList } from '@commerce/contracts';
import { queryOptions, type QueryClient } from '@tanstack/react-query';

export type Client = ApiClientOptions & { environmentId: string };

const RECENT_REQUESTS = 10;

export function apiKeyQuery(client: Client, id: string) {
  return queryOptions(operationQueryOptions(client, apiKeyGet, { id }));
}

/** The last logged requests of a key: every error and change, and a sample of the reads (§8.20). */
export function keyRequestsQuery(client: Client, id: string) {
  return queryOptions(
    operationQueryOptions(client, apiRequestLogList, {
      credential_id: id,
      first: RECENT_REQUESTS,
    }),
  );
}

export function invalidateKeys(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    predicate: ({ queryKey: [name] }) =>
      typeof name === 'string' && /^(api_key|audit_log)\./.test(name),
  });
}
