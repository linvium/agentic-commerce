import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { KeyValue, SectionCard } from '../detail';
import { cn } from '../ui';
import { OldValue } from './changed';

export type SummaryRow = {
  id: string;
  label: ReactNode;
  value: ReactNode;
  /** The figure before the edit; only passed when it differs. */
  was?: ReactNode;
};

/**
 * Old against new figures of an edit: rows, the new total large with the old one under it, and
 * whatever the caller puts below (an `OutcomeBox`, warnings). `busy` dims figures being recomputed.
 */
export function SummaryCard({
  icon,
  title,
  aside,
  rows,
  total,
  busy = false,
  children,
}: {
  icon: LucideIcon;
  title: string;
  aside?: ReactNode;
  rows: readonly SummaryRow[];
  total: { label: string; value: ReactNode; wasLabel: string; was?: ReactNode };
  busy?: boolean;
  children?: ReactNode;
}) {
  return (
    <SectionCard
      hue="payment"
      icon={icon}
      title={title}
      aside={aside ? <span className="text-muted-fg text-xs">{aside}</span> : null}
      className="shrink-0"
    >
      <dl aria-busy={busy} className={cn('py-2 transition-opacity', busy && 'opacity-60')}>
        {rows.map((row) => (
          <KeyValue key={row.id} label={row.label} mono>
            {row.was ? <OldValue className="mr-2">{row.was}</OldValue> : null}
            <span className={row.was ? 'font-semibold' : undefined}>{row.value}</span>
          </KeyValue>
        ))}
        <KeyValue label={total.label} mono strong>
          <span className="text-lg">{total.value}</span>
        </KeyValue>
        {total.was ? (
          <KeyValue label={total.wasLabel} mono>
            <OldValue>{total.was}</OldValue>
          </KeyValue>
        ) : null}
      </dl>
      {children}
    </SectionCard>
  );
}

const TONE = {
  info: 'bg-info-bg text-info-fg',
  warn: 'bg-warn-bg text-warn-fg',
  neutral: 'bg-subtle text-fg',
} as const;

/** The highlighted consequence of the edit: who pays or gets how much. */
export function OutcomeBox({
  tone = 'info',
  title,
  amount,
  children,
}: {
  tone?: keyof typeof TONE;
  title: string;
  amount?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div role="status" className={cn('mx-3 mb-3 rounded-lg p-3', TONE[tone])}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="font-semibold">{title}</p>
        {amount ? <p className="num text-base font-semibold">{amount}</p> : null}
      </div>
      {children ? <p className="mt-1">{children}</p> : null}
    </div>
  );
}
