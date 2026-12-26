import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useFailureToast } from '../../../shared/ui';
import { changeInbox, refreshInbox, type Client, type InboxChange } from '../api/queries';

/** A change of the inbox; what shows it is read again, a failure is told in a toast. */
export function useInboxChange(client: Client) {
  const queryClient = useQueryClient();
  const failed = useFailureToast();
  return useMutation({
    mutationFn: (change: InboxChange) => changeInbox(client, change),
    onSettled: () => refreshInbox(queryClient),
    onError: failed,
  });
}
