import {
  customerAddressList,
  customerDuplicates,
  customerDuplicatesReport,
  customerGet,
  customerMerge,
  customerNoteList,
  customerTimeline,
  orderList,
  type CustomerMergeField,
} from '@commerce/contracts';
import { callOperation, operationQueryOptions, type ApiClientOptions } from '@commerce/api-client';
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';

export function customerQuery(client: ApiClientOptions, environmentId: string, id: string) {
  return queryOptions(operationQueryOptions({ ...client, environmentId }, customerGet, { id }));
}

export function customerAddressesQuery(
  client: ApiClientOptions,
  environmentId: string,
  customerId: string,
) {
  return queryOptions(
    operationQueryOptions({ ...client, environmentId }, customerAddressList, {
      customer_id: customerId,
    }),
  );
}

export function customerNotesQuery(
  client: ApiClientOptions,
  environmentId: string,
  customerId: string,
) {
  return queryOptions(
    operationQueryOptions({ ...client, environmentId }, customerNoteList, {
      customer_id: customerId,
    }),
  );
}

export function customerTimelineQuery(
  client: ApiClientOptions,
  environmentId: string,
  customerId: string,
) {
  return queryOptions(
    operationQueryOptions({ ...client, environmentId }, customerTimeline, { id: customerId }),
  );
}

export function customerOrdersQuery(
  client: ApiClientOptions,
  environmentId: string,
  customerId: string,
) {
  return queryOptions(
    operationQueryOptions({ ...client, environmentId }, orderList, {
      first: 10,
      filter: { customer_id: { eq: customerId } },
    }),
  );
}

type Client = ApiClientOptions & { environmentId: string };

/** §8.8 who looks like the same person as a customer. */
export function customerDuplicatesQuery(client: Client, customerId: string) {
  return queryOptions(operationQueryOptions(client, customerDuplicates, { id: customerId }));
}

/** §8.8 the pairs of the whole environment, the likeliest first. */
export function duplicatePairsQuery(client: Client) {
  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- FE-30: `client` is the service object; the environment id in the key identifies it
  return infiniteQueryOptions({
    queryKey: [customerDuplicatesReport.name, client.environmentId] as const,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      callOperation(
        client,
        customerDuplicatesReport,
        { first: 50, ...(pageParam === undefined ? {} : { after: pageParam }) },
        { signal },
      ),
    getNextPageParam: (last) =>
      last.page_info.has_next_page ? (last.page_info.end_cursor ?? undefined) : undefined,
  });
}

export type Overrides = Partial<Record<CustomerMergeField, 'source'>>;

/** What a merge would move, asked again each time: the dry run changes nothing (§8.18). */
export function mergePreviewQuery(
  client: Client,
  sourceId: string,
  targetId: string,
  overrides: Overrides,
) {
  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- FE-30: `client` is the service object; the environment id in the key identifies it
  return queryOptions({
    queryKey: [customerMerge.name, client.environmentId, sourceId, targetId, overrides] as const,
    queryFn: ({ signal }) =>
      callOperation(
        client,
        customerMerge,
        {
          source_id: sourceId,
          target_id: targetId,
          field_overrides: overrides,
          dry_run: true,
        },
        { signal },
      ),
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
}
