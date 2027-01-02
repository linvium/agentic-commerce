import type { Customer } from '@commerce/contracts';
import { useFormat, useT } from '../../../shared/i18n';
import { StatusBadge } from '../../../shared/ui';
import { mergeMessages } from '../lib/merge-messages';
import { customersMessages } from '../lib/messages';
import { customerName } from '../lib/types';

/** Who a customer is, to tell two alike ones apart. */
export function CustomerFacts({ customer }: { customer: Customer }) {
  const t = useT();
  const format = useFormat();
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="flex flex-wrap items-center gap-2">
        <span className="font-medium break-words">{customerName(customer)}</span>
        {customer.is_guest_profile ? (
          <StatusBadge tone="neutral">{t(customersMessages.badges.guest)}</StatusBadge>
        ) : null}
      </span>
      <span className="break-all">{customer.email}</span>
      <span className="text-muted-fg text-xs">
        {t(mergeMessages.facts, {
          orders: customer.stats.orders_count,
          date: format.date(customer.created_at),
        })}
      </span>
    </span>
  );
}
