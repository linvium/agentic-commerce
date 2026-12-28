import type { OrderEvent } from '@commerce/contracts';
import {
  Check,
  Clock,
  CreditCard,
  FileText,
  MessageSquare,
  Package,
  PauseCircle,
  ShieldCheck,
  ShoppingBag,
  Truck,
  Undo2,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { TimelineHue } from '../../../shared/detail';

type Look = { icon: LucideIcon; hue: TimelineHue };

const EXACT: Record<string, Look> = {
  placed: { icon: ShoppingBag, hue: 'customer' },
  confirmed: { icon: Check, hue: 'payment' },
  cancelled: { icon: X, hue: 'bad' },
  expired: { icon: X, hue: 'bad' },
  risk_assessed: { icon: ShieldCheck, hue: 'risk' },
  hold_placed: { icon: PauseCircle, hue: 'risk' },
  hold_released: { icon: PauseCircle, hue: 'risk' },
  marked_as_paid: { icon: CreditCard, hue: 'payment' },
  fully_paid: { icon: CreditCard, hue: 'payment' },
  overcharged: { icon: CreditCard, hue: 'bad' },
  shipped: { icon: Truck, hue: 'delivery' },
  delivered: { icon: Truck, hue: 'delivery' },
  tracking_updated: { icon: Truck, hue: 'delivery' },
  ready_for_pickup: { icon: Package, hue: 'delivery' },
  picked_up: { icon: Package, hue: 'delivery' },
};

/** By the family of the type, for the many variants of one thing. */
const FAMILIES: readonly (readonly [RegExp, Look])[] = [
  [/failed|exception/, { icon: X, hue: 'bad' }],
  [/^(payment|refund|store_credit|gift_card)/, { icon: CreditCard, hue: 'payment' }],
  [/^(fulfillment|shipment|label)/, { icon: Truck, hue: 'delivery' }],
  [/^(return|exchange)/, { icon: Undo2, hue: 'items' }],
  [/^(invoice|packing_slip)/, { icon: FileText, hue: 'invoice' }],
  [/^note_/, { icon: MessageSquare, hue: 'neutral' }],
  [/^(line|edit_)/, { icon: ShoppingBag, hue: 'items' }],
];

export function eventLook(type: string): Look {
  return (
    EXACT[type] ??
    FAMILIES.find(([pattern]) => pattern.test(type))?.[1] ?? { icon: Clock, hue: 'neutral' }
  );
}

/** Events recorded in one transaction share a time: what follows from what comes later. */
const STAGE: Record<string, number> = { placed: 0, risk_assessed: 1, confirmed: 2, hold_placed: 3 };

/** Newest first. */
export function newestFirst(events: readonly OrderEvent[]): OrderEvent[] {
  return [...events].sort(
    (a, b) =>
      Date.parse(b.occurred_at) - Date.parse(a.occurred_at) ||
      (STAGE[b.type] ?? 0) - (STAGE[a.type] ?? 0),
  );
}
