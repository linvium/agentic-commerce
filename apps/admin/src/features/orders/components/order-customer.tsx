import type { Order } from '@commerce/contracts';
import { UserRound } from 'lucide-react';
import { Chip, InitialsAvatar, KeyValue, SectionCard } from '../../../shared/detail';
import { useT } from '../../../shared/i18n';
import { orderMessages as m } from '../messages';

export function customerName(order: Order): string {
  return [order.customer?.first_name, order.customer?.last_name].filter(Boolean).join(' ');
}

/** Who ordered, how to reach them, and what they wrote at checkout. */
export function OrderCustomer({ order }: { order: Order }) {
  const t = useT();
  const email = order.customer?.email ?? order.customer_email;
  const phone = order.customer_phone;
  const name = customerName(order) || email || t(m.detail.noCustomer);
  const notes = [
    [m.detail.customerNote, order.customer_note],
    [m.detail.giftMessage, order.gift_message],
    [m.detail.poNumber, order.purchase_order_number],
  ] as const;
  return (
    <SectionCard
      hue="customer"
      icon={UserRound}
      title={t(m.detail.customer)}
      aside={order.customer?.is_guest ? <Chip>{t(m.detail.guest)}</Chip> : null}
    >
      <div className="flex items-center gap-3 px-4 pt-3.5 pb-2.5">
        {order.customer || email ? <InitialsAvatar name={name} /> : null}
        <p className={order.customer || email ? 'min-w-0 font-semibold' : 'text-muted-fg'}>
          {name}
        </p>
      </div>
      <dl className="pb-2">
        {email ? (
          <KeyValue label={t(m.detail.email)}>
            <a href={`mailto:${email}`} className="text-info-fg break-all">
              {email}
            </a>
          </KeyValue>
        ) : null}
        {phone ? (
          <KeyValue label={t(m.detail.phone)} mono>
            <a href={`tel:${phone}`} className="text-info-fg">
              {phone}
            </a>
          </KeyValue>
        ) : null}
      </dl>
      {notes.map(([message, value]) =>
        value ? (
          <div key={message.key} className="border-border border-t px-4 py-2.5">
            <h3 className="text-muted-fg text-xs font-medium">{t(message)}</h3>
            <p className="break-words whitespace-pre-wrap">{value}</p>
          </div>
        ) : null,
      )}
    </SectionCard>
  );
}
