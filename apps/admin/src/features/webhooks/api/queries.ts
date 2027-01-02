import { callOperation, operationQueryOptions, type ApiClientOptions } from '@commerce/api-client';
import {
  eventTypeList,
  webhookDeliveryGet,
  webhookDeliveryList,
  webhookEndpointGet,
  webhookReplayJobList,
} from '@commerce/contracts';
import { infiniteQueryOptions, queryOptions, type QueryClient } from '@tanstack/react-query';
import { dayStart, type WebhookSearch } from '../lib/search';

export type Client = ApiClientOptions & { environmentId: string };

const DELIVERIES_PER_PAGE = 50;
const JOBS_SHOWN = 50;
const PROGRESS_MS = 3000;

export function webhookQuery(client: Client, id: string) {
  return queryOptions(operationQueryOptions(client, webhookEndpointGet, { id }));
}

/** The event catalog changes only with a release. */
export function eventTypesQuery(client: Client) {
  return queryOptions({
    ...operationQueryOptions(client, eventTypeList, {}),
    staleTime: Infinity,
  });
}

export function deliveriesQuery(client: Client, endpointId: string, search: WebhookSearch) {
  const { status, event, from, to } = search;
  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- FE-30: the environment id in the key identifies the client
  return infiniteQueryOptions({
    queryKey: [
      webhookDeliveryList.name,
      client.environmentId,
      endpointId,
      { status, event, from, to },
    ] as const,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      callOperation(
        client,
        webhookDeliveryList,
        {
          endpoint_id: endpointId,
          first: DELIVERIES_PER_PAGE,
          ...(pageParam === undefined ? {} : { after: pageParam }),
          ...(status === undefined ? {} : { status }),
          ...(event === undefined ? {} : { event_type: event }),
          ...(from === undefined ? {} : { created_from: dayStart(from) }),
          ...(to === undefined ? {} : { created_to: dayStart(to, 1) }),
        },
        { signal },
      ),
    getNextPageParam: (page) =>
      page.page_info.has_next_page ? (page.page_info.end_cursor ?? undefined) : undefined,
  });
}

export function deliveryQuery(client: Client, id: string) {
  return queryOptions(operationQueryOptions(client, webhookDeliveryGet, { id }));
}

/** Refreshes while a job is still working. */
export function replayJobsQuery(client: Client, endpointId: string) {
  return queryOptions({
    ...operationQueryOptions(client, webhookReplayJobList, {
      endpoint_id: endpointId,
      first: JOBS_SHOWN,
    }),
    refetchInterval: (query) =>
      query.state.data?.items.some((job) => job.status === 'pending' || job.status === 'running')
        ? PROGRESS_MS
        : false,
  });
}

/** Endpoints, their deliveries and replay jobs; the event catalog stays. */
export function invalidateWebhooks(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    predicate: ({ queryKey: [name] }) => typeof name === 'string' && name.startsWith('webhook_'),
  });
}
