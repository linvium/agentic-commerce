import { callOperation, type ApiClientOptions } from '@commerce/api-client';
import { assetPreviewUrls } from '@commerce/contracts';
import { queryOptions } from '@tanstack/react-query';

/** Preview URLs of up to 100 thumbnails, by asset id; an asset without a preview is left out. */
export function thumbnailsQuery(
  client: ApiClientOptions,
  environmentId: string,
  assetIds: readonly string[],
) {
  const ids = [...new Set(assetIds)].sort().slice(0, 100);
  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- FE-30: `client` is the service object; the environment id in the key identifies it
  return queryOptions({
    queryKey: [assetPreviewUrls.name, 'detail', environmentId, ids] as const,
    queryFn: async ({ signal }) => {
      const answer = await callOperation(
        { ...client, environmentId },
        assetPreviewUrls,
        { ids },
        { signal },
      );
      return new Map(
        answer.items.flatMap((item) => (item.url === null ? [] : [[item.id, item.url] as const])),
      );
    },
    enabled: ids.length > 0,
    retry: false,
    staleTime: 5 * 60_000,
  });
}
