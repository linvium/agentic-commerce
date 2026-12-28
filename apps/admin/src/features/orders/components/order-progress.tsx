import type { Order } from '@commerce/contracts';
import { CircleCheck, CreditCard, PackageCheck, ShoppingBag, Truck, X } from 'lucide-react';
import { ProgressStrip, type ProgressState, type ProgressStep } from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import { workLines } from '../lib/bundles';
import { orderStatusTones } from '../lib/orders-list';
import { orderMessages as m } from '../messages';

type Step = Omit<ProgressStep, 'state' | 'label'> & {
  done: boolean;
  /** The label once done, and while it is still to be done. */
  label: string;
  todo: string;
};

const FULFILLED = new Set(['fulfilled', 'partially_returned', 'returned']);
const SHIPPED = new Set(['shipped', 'partially_delivered', 'delivered']);
const PAID = new Set(['full', 'overcharged']);

/** Placed → confirmed → fulfilled → shipped → paid, from the statuses of the order. */
export function OrderProgress({ order }: { order: Order }) {
  const t = useT();
  const format = useFormat();
  const on = (value: string | null) => (value === null ? undefined : format.dateTime(value));
  const closed = order.status === 'cancelled' || order.status === 'expired';
  const units = workLines(order).reduce((sum, line) => sum + line.quantity_to_fulfill, 0);
  const shipment = orderStatusTones.shipment[order.shipment_status];
  const delivered = order.shipment_status === 'delivered';
  const steps: Step[] = [
    {
      key: 'placed',
      icon: ShoppingBag,
      done: order.placed_at !== null,
      label: t(m.progress.placed),
      todo: t(m.progress.placed),
      detail: on(order.placed_at),
    },
    {
      key: 'confirmed',
      icon: CircleCheck,
      done: order.confirmed_at !== null,
      label: t(m.progress.confirmed),
      todo: t(m.progress.confirm),
      detail: on(order.confirmed_at),
    },
    {
      key: 'fulfilled',
      icon: PackageCheck,
      done: FULFILLED.has(order.status),
      label: t(m.progress.fulfilled),
      todo: t(m.progress.fulfill),
      detail: on(order.fulfilled_at),
    },
    ...(order.requires_shipping
      ? [
          {
            key: 'shipped',
            icon: Truck,
            done: SHIPPED.has(order.shipment_status),
            label: t(delivered ? m.progress.delivered : m.progress.shipped),
            todo: t(m.progress.ship),
            detail: shipment ? t(shipment.label) : undefined,
          },
        ]
      : []),
    {
      key: 'paid',
      icon: CreditCard,
      done: PAID.has(order.payment.charge_status),
      label: t(m.progress.paid),
      todo: t(m.progress.paid),
      detail: on(order.paid_at) ?? order.payment.payment_method_summary ?? undefined,
    },
  ];
  // A closed order has no next step: what happened, then how it ended.
  const shown = closed ? steps.filter((step) => step.done) : steps;
  const next = closed ? undefined : shown.find((step) => !step.done);
  const rendered: ProgressStep[] = shown.map((step) => {
    const state: ProgressState = step.done ? 'done' : step === next ? 'next' : 'upcoming';
    const hint =
      state !== 'next'
        ? step.detail
        : step.key === 'fulfilled' && units > 0
          ? t(m.progress.nextUnits, { units })
          : t(m.progress.nextStep);
    return {
      key: step.key,
      icon: step.icon,
      state,
      label: step.done ? step.label : step.todo,
      detail: hint,
    };
  });
  if (closed) {
    const expired = order.status === 'expired';
    rendered.push({
      key: order.status,
      icon: X,
      state: 'stopped',
      label: t(expired ? m.progress.expired : m.progress.cancelled),
      detail: on(expired ? order.expired_at : order.cancelled_at),
    });
  }
  return <ProgressStrip label={t(m.progress.label)} steps={rendered} />;
}
