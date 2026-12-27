import type { StorefrontOrderStatusLabel } from '@commerce/contracts';

/** The facts of an order that decide what the shopper is told (F18 §9.11). */
export type StatusFacts = {
  status: string;
  refundStatus: string;
  chargeStatus: string;
  paymentDueAt: unknown;
  shipmentStatus: string;
};

export function statusLabelOf(facts: StatusFacts): StorefrontOrderStatusLabel {
  if (facts.status === 'cancelled' || facts.status === 'expired') return 'cancelled';
  if (facts.refundStatus === 'full') return 'refunded';
  if (facts.chargeStatus === 'none' && facts.paymentDueAt !== null) return 'awaiting_payment';
  switch (facts.shipmentStatus) {
    case 'partially_shipped':
    case 'partially_delivered':
      return 'partially_shipped';
    case 'shipped':
      return 'shipped';
    case 'delivered':
      return 'delivered';
    default:
      return 'processing';
  }
}
