import { callOperation, type ApiClientOptions } from '@commerce/api-client';
import { adminSearchQuery } from '@commerce/contracts';
import type { PaletteEntry } from '../shared/command';
import type { useFormat, useT } from '../shared/i18n';
import { commandMessages, foundMessages } from './command-messages';

type SearchEntitiesOptions = {
  client: ApiClientOptions;
  /** The path of the store dashboard, which the results open below. */
  base: string;
  t: ReturnType<typeof useT>;
  format: ReturnType<typeof useFormat>;
  go: (href: string) => void;
};

/** The entity search of the palette (F22.11): orders, customers, products and the other kinds. */
export async function searchEntities(
  q: string,
  { client, base, t, format, go }: SearchEntitiesOptions,
): Promise<PaletteEntry[]> {
  const { groups } = await callOperation(client, adminSearchQuery, { q });
  return groups.flatMap(({ entity_type, items }) =>
    items.map((item): PaletteEntry => {
      const href = `${base}${item.url_path}`;
      const amount = item.amount && format.money(item.amount.amount, item.amount.currency);
      const subtitle = [item.subtitle, amount].filter(Boolean).join(' · ');
      const exact = item.matched === 'identifier';
      return {
        id: `entity:${entity_type}:${item.id}`,
        kind: 'entity',
        label: item.title,
        group: t(foundMessages[entity_type]),
        ...(subtitle ? { subtitle } : {}),
        ...(exact ? { exact, hint: t(commandMessages.exact) } : {}),
        href,
        visit: { entity_type, entity_id: item.id, label: item.title.slice(0, 160), route: href },
        run: () => {
          go(href);
        },
      };
    }),
  );
}
