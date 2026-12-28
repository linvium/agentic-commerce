/**
 * The fixed hue of each section type of a detail page (design README §11). A section keeps its hue
 * on every entity; `neutral` is for timelines and tags. The colours are theme tokens (app.css).
 */
export type SectionHue =
  'items' | 'payment' | 'customer' | 'delivery' | 'invoice' | 'risk' | 'neutral';

export const HUE_TINT: Record<SectionHue, string> = {
  items: 'bg-section-items-bg text-section-items-fg',
  payment: 'bg-section-payment-bg text-section-payment-fg',
  customer: 'bg-section-customer-bg text-section-customer-fg',
  delivery: 'bg-section-delivery-bg text-section-delivery-fg',
  invoice: 'bg-section-invoice-bg text-section-invoice-fg',
  risk: 'bg-section-risk-bg text-section-risk-fg',
  neutral: 'bg-section-neutral-bg text-section-neutral-fg',
};
