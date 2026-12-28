import type { Order, OrderEditPreview } from '@commerce/contracts';
import { CreditCard } from 'lucide-react';
import { Chip } from '../../../shared/detail';
import { OutcomeBox, SummaryCard, type SummaryRow } from '../../../shared/edit';
import { useFormat, useT } from '../../../shared/i18n';
import { editMessages as m } from '../lib/edit-messages';

const differs = (a: string, b: string) => Number(a) !== Number(b);

/**
 * Old against new totals and what that means for the customer. Every figure is the server's: the
 * preview of the last staged change, or the order itself before there is one.
 */
export function EditSummary({
  order,
  preview,
  method,
  busy,
  stale,
}: {
  order: Order;
  preview: OrderEditPreview | null;
  /** The delivery method the figures are for. */
  method: string | null;
  busy: boolean;
  /** The last change was refused, so the figures do not include it. */
  stale: boolean;
}) {
  const t = useT();
  const format = useFormat();
  const money = (amount: string) => format.money(amount, order.currency);
  const before = preview?.totals_before;
  const after = preview?.totals_after ?? {
    subtotal: order.totals.subtotal.gross,
    discount: order.totals.total_discount,
    shipping: order.totals.shipping.gross,
    tax: order.totals.tax,
    total: order.totals.total.gross,
  };
  const was = (key: keyof typeof after) =>
    before && differs(before[key], after[key]) ? money(before[key]) : undefined;
  const rows: SummaryRow[] = (['subtotal', 'discount', 'shipping', 'tax'] as const).map((key) => ({
    id: key,
    label: key === 'shipping' && method ? t(m.totals.shippingBy, { method }) : t(m.totals[key]),
    value:
      key === 'shipping' && Number(after[key]) === 0 ? (
        <Chip hue="payment">{t(m.totals.free)}</Chip>
      ) : (
        money(after[key])
      ),
    was: was(key),
  }));
  const balance = Number(preview?.balance ?? '0');
  const paid = Number(order.payment.total_charged) > 0;
  const stock = preview?.stock_problems ?? [];
  return (
    <SummaryCard
      icon={CreditCard}
      title={t(preview ? m.totals.title : m.totals.currentTitle)}
      aside={t(busy ? m.totals.updating : m.totals.live)}
      rows={rows}
      total={{
        label: t(preview ? m.totals.newTotal : m.totals.total),
        value: money(after.total),
        wasLabel: t(m.totals.was),
        was: was('total'),
      }}
      busy={busy}
    >
      {stale ? <OutcomeBox tone="warn" title={t(m.totals.stale)} /> : null}
      {preview?.tax_status === 'estimated' || preview?.tax_status === 'error' ? (
        <p className="text-warn-fg px-4 pb-3">
          {t(preview.tax_status === 'error' ? m.totals.taxError : m.totals.taxEstimated)}
        </p>
      ) : null}
      {preview && !stale ? (
        balance > 0 ? (
          <OutcomeBox title={t(m.outcome.more)} amount={`+ ${money(preview.balance)}`}>
            {t(m.outcome.moreHint)}
          </OutcomeBox>
        ) : balance < 0 ? (
          <OutcomeBox
            title={t(paid ? m.outcome.refund : m.outcome.less)}
            amount={`− ${money(String(-balance))}`}
          >
            {t(paid ? m.outcome.refundHint : m.outcome.lessHint)}
          </OutcomeBox>
        ) : (
          <OutcomeBox tone="neutral" title={t(m.outcome.none)} />
        )
      ) : null}
      {stock.length > 0 ? (
        <ul className="text-warn-fg px-4 pb-3">
          {stock.map((item) => (
            <li key={item.variant_id}>
              {t(m.stock, {
                name:
                  preview?.lines.find((line) => line.variant_id === item.variant_id)
                    ?.product_name ?? item.variant_id,
                required: item.required,
                available: item.available,
              })}
            </li>
          ))}
        </ul>
      ) : null}
    </SummaryCard>
  );
}
