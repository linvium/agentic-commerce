import { callOperation, type ApiClientOptions } from '@commerce/api-client';
import { environmentSetMaintenance } from '@commerce/contracts';
import type { QueryClient } from '@tanstack/react-query';
import { dashboardContextQuery, switchTargetsQuery } from '../../dashboard';

export function setMaintenance(
  client: ApiClientOptions,
  organization: string,
  input: {
    id: string;
    enabled: boolean;
    message?: string | null;
    expected_end_at?: string | null;
  },
) {
  return callOperation({ ...client, organization }, environmentSetMaintenance, input);
}

/** The status is part of what the shell loads: the banner, and the environments of the switcher. */
export async function refreshStatus(
  queryClient: QueryClient,
  client: ApiClientOptions,
  environmentId: string,
): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: dashboardContextQuery(client, environmentId).queryKey,
    }),
    queryClient.invalidateQueries({ queryKey: switchTargetsQuery(client).queryKey }),
  ]);
}
