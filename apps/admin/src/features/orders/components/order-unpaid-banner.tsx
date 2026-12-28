import type { Order } from '@commerce/contracts';
import { useFormat, useT } from '../../../shared/i18n';
import { orderMessages as m } from '../messages';

type Props = { order: Order };

const OPEN_CHARGE = new Set(['none', 'partial']);

/**
 * The unpaid-order banners of the order detail (§12.2, slice F18.14): the payment due date with the
 * reminders sent, the overdue note of a partly paid order, and an expired order. Reactivate, when a
 * late payment arrived (BR-F18-74), is the page's primary action.
 */
export function OrderUnpaidBanner({ order }: Props) {
  const t = useT();
  const format = useFormat();
  const p = order.payment;
  const banner = 'bg-warn-bg text-warn-fg flex flex-col gap-1 rounded-lg p-3 text-sm font-medium';

  if (order.status === 'expired') {
    return (
      <div role="status" className={banner}>
        <p>
          {t(m.unpaid.expired, {
            date: order.expired_at ? format.dateTime(order.expired_at) : '',
          })}
        </p>
        {order.available_actions.includes('reactivate') && p.charge_status === 'overcharged' ? (
          <p>{t(m.unpaid.paidAfterExpiry)}</p>
        ) : null}
      </div>
    );
  }

  if (p.payment_due_at === null || !OPEN_CHARGE.has(p.charge_status)) return null;
  if (order.status === 'cancelled' || order.status === 'draft') return null;
  return (
    <div role="status" className={banner}>
      {p.payment_overdue_at
        ? t(m.unpaid.overdue, { date: format.dateTime(p.payment_due_at) })
        : t(m.unpaid.due, {
            when: format.relative(p.payment_due_at),
            count: p.payment_reminders_sent,
          })}
    </div>
  );
}
