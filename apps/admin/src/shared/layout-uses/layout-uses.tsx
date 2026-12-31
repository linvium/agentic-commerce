import type { ApiClientOptions } from '@commerce/api-client';
import type { LayoutUse } from '@commerce/contracts';
import { useQuery } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { LayoutTemplate } from 'lucide-react';
import { SectionCard } from '../detail';
import { useI18n, useT } from '../i18n';
import { Button, StatusBadge } from '../ui';
import { layoutUsesMessages as m } from './messages';
import { layoutUseName, layoutUsesQuery } from './uses';

const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

/** In a dialog that deletes: which layouts lose something. Nothing when none does. */
export function LayoutUsesNote({
  client,
  ids,
}: {
  client: ApiClientOptions;
  ids: readonly string[];
}) {
  const t = useT();
  const { data, isError } = useQuery(layoutUsesQuery(client, ids));
  if (isError) return <p className="text-muted-fg text-sm">{t(m.failed)}</p>;
  if (!data || data.total === 0) return null;
  return (
    <div className="border-border flex flex-col gap-2 rounded-md border p-3 text-sm">
      <p>{t(m.warning, { count: data.total })}</p>
      <ul className="flex max-h-48 flex-col gap-1 overflow-auto">
        {data.items.map((use) => (
          <li key={use.layout_id} className="flex items-center justify-between gap-3">
            <UseName use={use} />
            <DraftOnly use={use} />
          </li>
        ))}
      </ul>
      <More total={data.total} shown={data.items.length} />
    </div>
  );
}

/** On the page of a product or a category: the layouts that show it. Nothing when none does. */
export function LayoutUsesCard({ client, id }: { client: ApiClientOptions; id: string }) {
  const t = useT();
  const router = useRouter();
  const params = storeRoute.useParams();
  const { data } = useQuery(layoutUsesQuery(client, [id]));
  if (!data || data.total === 0) return null;
  return (
    <SectionCard
      hue="neutral"
      icon={LayoutTemplate}
      title={t(m.title)}
      count={t(m.count, { count: data.total })}
    >
      <ul className="py-2">
        {data.items.map((use) => (
          <li key={use.layout_id} className="flex items-center justify-between gap-3 px-2">
            <Button
              variant="ghost"
              size="sm"
              className="min-w-0"
              onClick={() => {
                void router.navigate({
                  to: '/$orgSlug/$storeSlug/$envSlug/layouts/$layoutId',
                  params: { ...params, layoutId: use.layout_id },
                });
              }}
            >
              <UseName use={use} />
            </Button>
            <DraftOnly use={use} />
          </li>
        ))}
      </ul>
      <More total={data.total} shown={data.items.length} />
    </SectionCard>
  );
}

function UseName({ use }: { use: LayoutUse }) {
  const t = useT();
  const { language } = useI18n();
  return (
    <span className="truncate">
      {t(m.name, { layout: layoutUseName(use, t, language), shop: use.client_name })}
    </span>
  );
}

function DraftOnly({ use }: { use: LayoutUse }) {
  const t = useT();
  return use.in_published ? null : <StatusBadge tone="neutral">{t(m.draftOnly)}</StatusBadge>;
}

function More({ total, shown }: { total: number; shown: number }) {
  const t = useT();
  return total > shown ? (
    <p className="text-muted-fg px-4 pb-2 text-xs">{t(m.more, { count: total - shown })}</p>
  ) : null;
}
