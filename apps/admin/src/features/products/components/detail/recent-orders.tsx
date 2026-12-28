import type { Product } from '@commerce/contracts';
import { UserRound } from 'lucide-react';
import { useState } from 'react';
import { SectionCard } from '../../../../shared/detail';
import { useFormat, useT } from '../../../../shared/i18n';
import { StatusBadge } from '../../../../shared/ui';
import { productMessages as m } from '../../lib/messages';
import { SAMPLE_RECENT_ORDERS } from '../../lib/sample-statistics';
import { SampleChip } from './sample-chip';

const STATUS = {
  unfulfilled: { label: m.page.unfulfilled, tone: 'warn' },
  fulfilled: { label: m.page.fulfilled, tone: 'ok' },
  returned: { label: m.page.returnedOrder, tone: 'bad' },
} as const;

const HEAD = 'text-muted-fg border-border border-b px-4 py-2 text-xs font-medium';
const CELL = 'border-border border-b px-4 py-2.5';
const DAY_MS = 86_400_000;

/** Sample orders of the product, until an API lists them. */
export function RecentOrders({ product, currency }: { product: Product; currency: string }) {
  const t = useT();
  const format = useFormat();
  const [now] = useState(() => Date.now());
  return (
    <SectionCard
      hue="customer"
      icon={UserRound}
      title={t(m.page.recentOrders)}
      aside={<SampleChip />}
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] border-separate border-spacing-0 text-left [&_tbody_tr:last-child>*]:border-b-0">
          <thead>
            <tr>
              <th scope="col" className={HEAD}>
                {t(m.page.order)}
              </th>
              <th scope="col" className={HEAD}>
                {t(m.page.customer)}
              </th>
              <th scope="col" className={HEAD}>
                {t(m.page.bought)}
              </th>
              <th scope="col" className={`${HEAD} text-right`}>
                {t(m.page.lineTotal)}
              </th>
              <th scope="col" className={HEAD}>
                {t(m.page.orderStatus)}
              </th>
              <th scope="col" className={HEAD}>
                {t(m.page.placed)}
              </th>
            </tr>
          </thead>
          <tbody>
            {SAMPLE_RECENT_ORDERS.map((order) => (
              <tr key={order.number}>
                <th scope="row" className={`${CELL} num font-medium`}>
                  {order.number}
                </th>
                <td className={CELL}>{order.customer}</td>
                <td className={CELL}>
                  {t(m.page.boughtLine, {
                    quantity: order.quantity,
                    variant:
                      product.variants[order.variant % Math.max(product.variants.length, 1)]
                        ?.display_name ?? product.name,
                  })}
                </td>
                <td className={`${CELL} num text-right`}>
                  {format.money(order.lineTotal, currency)}
                </td>
                <td className={CELL}>
                  <StatusBadge tone={STATUS[order.status].tone}>
                    {t(STATUS[order.status].label)}
                  </StatusBadge>
                </td>
                <td className={`${CELL} text-muted-fg`}>
                  {format.date(now - order.daysAgo * DAY_MS)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
}
