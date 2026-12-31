import { operationQueryOptions, type ApiClientOptions } from '@commerce/api-client';
import { returnList, type Order } from '@commerce/contracts';
import { useQuery } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import { Undo2 } from 'lucide-react';
import { SectionCard } from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import { StatusBadge } from '../../../shared/ui';
import { returnMessages as m } from '../lib/return-messages';
import { RETURN_STATUS } from '../lib/returns-list';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

/** §12.4 item 4: the returns of the order, each linking to its own page. Hidden without any. */
export function OrderReturns({
  client,
  order,
}: {
  client: ApiClientOptions & { environmentId: string };
  order: Order;
}) {
  const t = useT();
  const format = useFormat();
  const params = route.useParams();
  const returns = useQuery(
    operationQueryOptions(client, returnList, { order_id: order.id, first: 50 }),
  );
  const items = returns.data?.items ?? [];
  if (items.length === 0) return null;

  return (
    <SectionCard hue="delivery" icon={Undo2} title={t(m.title)}>
      <ul className="divide-border divide-y">
        {items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
            <Link
              to="/$orgSlug/$storeSlug/$envSlug/returns/$returnId"
              params={{ ...params, returnId: item.id }}
              className="num font-medium underline"
            >
              {item.number}
            </Link>
            <span className="text-muted-fg text-sm">
              {t(m.detail.units, {
                count: item.lines.reduce((sum, line) => sum + line.quantity_requested, 0),
              })}
            </span>
            <span className="text-muted-fg text-sm">{format.date(item.requested_at)}</span>
            <span className="ml-auto">
              <StatusBadge tone={RETURN_STATUS[item.status].tone}>
                {t(RETURN_STATUS[item.status].label)}
              </StatusBadge>
            </span>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
