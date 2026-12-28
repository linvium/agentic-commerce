import type { Order } from '@commerce/contracts';
import { useFormat, useT } from '../../../shared/i18n';
import { StatusBadge } from '../../../shared/ui';
import { orderStatusTones } from '../lib/orders-list';
import { orderMessages as m } from '../messages';

type OrderSummaryLineProps = {
  who: string | null;
  total: string;
  currency: string;
  status: Order['status'];
  chargeStatus: Order['payment']['charge_status'];
  onHold: boolean;
  test: boolean;
};

/** Who, how much and the statuses beside the order number; the pending header shows it too. */
export function OrderSummaryLine({
  who,
  total,
  currency,
  status,
  chargeStatus,
  onHold,
  test,
}: OrderSummaryLineProps) {
  const t = useT();
  const format = useFormat();
  const state = orderStatusTones.status[status];
  const charge = orderStatusTones.charge[chargeStatus];
  return (
    <>
      <span className="text-muted-fg">
        {who ? `${who} · ` : null}
        <span className="num">{format.money(total, currency)}</span>
      </span>
      <span className="flex flex-wrap items-center gap-2">
        {charge ? <StatusBadge tone={charge.tone}>{t(charge.label)}</StatusBadge> : null}
        {state ? <StatusBadge tone={state.tone}>{t(state.label)}</StatusBadge> : null}
        {onHold ? <StatusBadge tone="bad">{t(m.detail.onHold)}</StatusBadge> : null}
        {test ? <StatusBadge tone="neutral">{t(m.detail.test)}</StatusBadge> : null}
      </span>
    </>
  );
}
