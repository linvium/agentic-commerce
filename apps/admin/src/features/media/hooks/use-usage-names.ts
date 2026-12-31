import type { ApiClientOptions } from '@commerce/api-client';
import type { AssetUsage } from '@commerce/contracts';
import { useQuery } from '@tanstack/react-query';
import { useI18n, useT } from '../../../shared/i18n';
import { layoutUseName, layoutUsesQuery } from '../../../shared/layout-uses';

/** What to call a place that uses the asset: shop layouts by their page, the rest by label or id. */
export function useUsageNames(api: ApiClientOptions, assetId: string) {
  const t = useT();
  const { language } = useI18n();
  const { data } = useQuery(layoutUsesQuery(api, [assetId]));
  const layouts = new Map(
    data?.items.map((use) => [use.layout_id, layoutUseName(use, t, language)]),
  );
  return (usage: AssetUsage) =>
    usage.entity_label ?? layouts.get(usage.entity_id) ?? usage.entity_id;
}
