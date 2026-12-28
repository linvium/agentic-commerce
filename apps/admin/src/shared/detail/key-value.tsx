import type { ReactNode } from 'react';
import { cn } from '../ui';

/** Label and value rows of a section; place `KeyValue`s inside. */
export function KeyValueList({ children, className }: { children: ReactNode; className?: string }) {
  return <dl className={cn('py-2', className)}>{children}</dl>;
}

export function KeyValue({
  label,
  children,
  mono = false,
  strong = false,
  className,
}: {
  label: ReactNode;
  children: ReactNode;
  /** Money, numbers, codes. */
  mono?: boolean;
  /** The row that sums the ones above it. */
  strong?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 px-4 py-1.5',
        strong && 'border-border mt-1.5 border-t pt-3 font-semibold',
        className,
      )}
    >
      <dt className={strong ? undefined : 'text-muted-fg'}>{label}</dt>
      <dd
        className={cn('min-w-0 text-right break-words', mono && 'num', strong && mono && 'text-sm')}
      >
        {children}
      </dd>
    </div>
  );
}
