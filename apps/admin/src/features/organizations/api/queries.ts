import {
  dashboardSwitchTargets,
  organizationCreate,
  organizationListMine,
  storeCreate,
  storeGet,
  type Store,
} from '@commerce/contracts';
import { callOperation, operationQueryOptions, type ApiClientOptions } from '@commerce/api-client';
import { queryOptions, type QueryClient } from '@tanstack/react-query';
import type { z } from 'zod';

const STALE_MS = 60_000;
/** How often a new store is asked whether its environments are ready. */
const PROVISIONING_MS = 2_000;

export function myOrganizationsQuery(client: ApiClientOptions) {
  return queryOptions({
    ...operationQueryOptions(client, organizationListMine, { first: 100 }),
    staleTime: STALE_MS,
  });
}

export async function createOrganization(
  client: ApiClientOptions,
  queryClient: QueryClient,
  input: z.input<typeof organizationCreate.input>,
) {
  const created = await callOperation(client, organizationCreate, input);
  // The dashboard of the new organization opens from the switch targets.
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: [organizationListMine.name] }),
    refreshSwitchTargets(queryClient),
  ]);
  return created;
}

export function createStore(client: ApiClientOptions, input: z.input<typeof storeCreate.input>) {
  return callOperation(client, storeCreate, input);
}

/** The sidebar and the lists of stores read the switch targets. */
export function refreshSwitchTargets(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: [dashboardSwitchTargets.name] });
}

const isPreparing = (store: Store | undefined) =>
  store?.environments.some((item) => item.status === 'provisioning') ?? false;

/**
 * A store asked again until none of its environments is being prepared. Only ready environments are
 * switch targets, so those are read again before the store is shown as ready.
 */
export function newStoreQuery(client: ApiClientOptions, queryClient: QueryClient, id: string) {
  return queryOptions({
    ...operationQueryOptions(client, storeGet, { id }),
    queryFn: async () => {
      const store = await callOperation(client, storeGet, { id });
      if (!isPreparing(store)) await refreshSwitchTargets(queryClient);
      return store;
    },
    refetchInterval: (query) => (isPreparing(query.state.data) ? PROVISIONING_MS : false),
  });
}
