import type { ReactNode } from 'react';
import { useT } from '../i18n';
import { cn } from './cn';
import { uiMessages } from './messages';

/** One placeholder shape; size it with utilities. Still under reduced motion. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-slot="skeleton"
      className={cn('bg-border block animate-pulse rounded motion-reduce:animate-none', className)}
    />
  );
}

/** A region that is loading: screen readers hear one polite "Loading…" and none of the shapes. */
export function SkeletonRegion({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <div role="status" className={className}>
      <span className="sr-only">{t(uiMessages.loading)}</span>
      <div aria-hidden="true" className="contents">
        {children}
      </div>
    </div>
  );
}
