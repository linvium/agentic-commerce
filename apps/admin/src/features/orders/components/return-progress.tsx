import type { Return } from '@commerce/contracts';
import { Check, CircleDashed, Inbox, PackageCheck, Truck, Undo2, X } from 'lucide-react';
import { ProgressStrip, type ProgressStep } from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import { returnMessages as m } from '../lib/return-messages';
import { RETURN_STATUS } from '../lib/returns-list';

/** How many steps a return that stays open has, for the skeleton of the strip. */
export const RETURN_STEPS = 5;

/** Where the return stands: requested, approved, shipped back, received, completed (§12.5). */
export function ReturnProgress({ item }: { item: Return }) {
  const t = useT();
  const format = useFormat();
  const shipped = item.return_method !== 'keep_item';
  const path = [
    {
      key: 'requested',
      label: t(RETURN_STATUS.requested.label),
      at: item.requested_at,
      icon: Undo2,
    },
    { key: 'approved', label: t(RETURN_STATUS.approved.label), at: item.approved_at, icon: Check },
    ...(shipped
      ? [
          {
            key: 'in_transit',
            label: t(m.detail.inTransitAt),
            at: item.in_transit_at,
            icon: Truck,
          },
          {
            key: 'received',
            label: t(RETURN_STATUS.received.label),
            at: item.received_at,
            icon: Inbox,
          },
        ]
      : []),
    {
      key: 'completed',
      label: t(RETURN_STATUS.completed.label),
      at: item.completed_at,
      icon: PackageCheck,
    },
  ];
  const closed =
    item.status === 'rejected' || item.status === 'cancelled'
      ? {
          key: item.status,
          label: t(RETURN_STATUS[item.status].label),
          at: item.status === 'rejected' ? item.rejected_at : item.cancelled_at,
        }
      : null;
  // A later step can be done while an earlier one was skipped (received without "shipped back").
  const reached = path.reduce((last, step, index) => (step.at ? index : last), 0);
  const steps: ProgressStep[] = path.flatMap((step, index) => {
    const done = step.at !== null;
    if (closed && !done) return [];
    return [
      {
        key: step.key,
        label: step.label,
        detail: step.at ? format.dateTime(step.at) : undefined,
        icon: step.icon,
        state: done ? 'done' : index === reached + 1 ? 'next' : 'upcoming',
      },
    ];
  });
  if (closed) {
    steps.push({
      key: closed.key,
      label: closed.label,
      detail: closed.at ? format.dateTime(closed.at) : undefined,
      icon: closed.key === 'rejected' ? X : CircleDashed,
      state: 'stopped',
    });
  }
  return <ProgressStrip label={t(m.detail.progress)} steps={steps} />;
}
