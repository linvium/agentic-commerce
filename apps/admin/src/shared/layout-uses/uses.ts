import { ApiRequestError, callOperation, type ApiClientOptions } from '@commerce/api-client';
import { storefrontLayoutUses, type LayoutUse } from '@commerce/contracts';
import { queryOptions } from '@tanstack/react-query';
import type { Translate } from '../i18n';
import { layoutTargetMessages as m } from './messages';

const MAX_IDS = 100;
const NONE = { items: [] as LayoutUse[], total: 0 };

/** The layouts that use any of the things. Without `layouts:read` there is nothing to tell. */
export function layoutUsesQuery(client: ApiClientOptions, ids: readonly string[]) {
  const asked = [...new Set(ids)].sort().slice(0, MAX_IDS);
  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- FE-30: `client` is the service object; the environment id in the key identifies it
  return queryOptions({
    queryKey: [storefrontLayoutUses.name, client.environmentId, asked] as const,
    queryFn: async ({ signal }) => {
      try {
        return await callOperation(client, storefrontLayoutUses, { ids: asked }, { signal });
      } catch (error) {
        if (error instanceof ApiRequestError && error.status === 403) return NONE;
        throw error;
      }
    },
    enabled: asked.length > 0,
    retry: false,
  });
}

/** `cart_drawer` → `Cart drawer`: a template or placement the developer gave no label. */
function humanize(key: string): string {
  const words = key.replaceAll(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "Home page", "Landing page: Campaign", "Category Shoes". */
export function layoutUseName(use: LayoutUse, t: Translate, language: string): string {
  const { type, id, key } = use.target;
  if (type === 'home') return t(m.home);
  if (type === 'custom') {
    const placement = key ?? use.template_key;
    const label = use.template_label?.[language] ?? use.template_label?.['en'];
    const template = label ?? humanize(use.template_key);
    return placement === use.template_key
      ? template
      : t(m.custom, { template, placement: humanize(placement) });
  }
  if (id !== null) return t(m.one[type], { name: use.target_name ?? id });
  if (key !== null && (type === 'product' || type === 'page')) {
    return t(m.group[type], { name: use.target_name ?? key });
  }
  return t(m.all[type]);
}
