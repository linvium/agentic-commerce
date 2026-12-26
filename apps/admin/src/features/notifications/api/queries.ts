import { callOperation, operationQueryOptions, type ApiClientOptions } from '@commerce/api-client';
import {
  staffNotificationArchive,
  staffNotificationCountUnread,
  staffNotificationList,
  staffNotificationMarkRead,
  staffNotificationMarkUnread,
  staffNotificationUnarchive,
  type StaffNotification,
} from '@commerce/contracts';
import { infiniteQueryOptions, queryOptions, type QueryClient } from '@tanstack/react-query';

export type Client = ApiClientOptions & { environmentId: string };
export type InboxView = 'unread' | 'all' | 'archived';
export type Severity = StaffNotification['severity'];

/** There is no live connection yet (F25 §13): the dashboard asks twice a minute. */
const POLL_MS = 30_000;

export function unreadQuery(client: Client) {
  return queryOptions({
    ...operationQueryOptions(client, staffNotificationCountUnread, {}),
    refetchInterval: POLL_MS,
  });
}

/** The latest unread notifications, for the card of the home page. */
export function latestUnreadQuery(client: Client, first: number) {
  return queryOptions(
    operationQueryOptions(client, staffNotificationList, { state: 'unread', first }),
  );
}

export function inboxQuery(client: Client, state: InboxView, severity: Severity | null) {
  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- FE-20: the client is the session's, the environment scopes the key
  return infiniteQueryOptions({
    queryKey: [staffNotificationList.name, client.environmentId, 'inbox', state, severity],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      callOperation(
        client,
        staffNotificationList,
        {
          state,
          first: 30,
          ...(severity === null ? {} : { severity }),
          ...(pageParam === undefined ? {} : { after: pageParam }),
        },
        { signal },
      ),
    getNextPageParam: ({ page_info: info }) =>
      info.has_next_page ? (info.end_cursor ?? undefined) : undefined,
    refetchOnMount: 'always',
  });
}

export type InboxChange =
  | { do: 'read' | 'unread' | 'archive' | 'unarchive'; id: string }
  | { do: 'read_all'; before: string }
  | { do: 'archive_read' };

export function changeInbox(client: Client, change: InboxChange) {
  switch (change.do) {
    case 'read':
      return callOperation(client, staffNotificationMarkRead, { ids: [change.id] });
    case 'unread':
      return callOperation(client, staffNotificationMarkUnread, { ids: [change.id] });
    case 'archive':
      return callOperation(client, staffNotificationArchive, { ids: [change.id] });
    case 'unarchive':
      return callOperation(client, staffNotificationUnarchive, { ids: [change.id] });
    case 'read_all':
      return callOperation(client, staffNotificationMarkRead, {
        all: true,
        before: change.before,
      });
    case 'archive_read':
      return callOperation(client, staffNotificationArchive, { all_read: true });
  }
}

const INBOX: readonly unknown[] = [staffNotificationList.name, staffNotificationCountUnread.name];

/** The badge, the drawer and the card of the home page after a change or a new notification. */
export function refreshInbox(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    predicate: ({ queryKey: [name] }) => INBOX.includes(name),
  });
}
