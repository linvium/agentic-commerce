import type { ReactNode } from 'react';
import { useT } from '../i18n';
import { cn } from '../ui';
import { editBlockMessages as m } from './messages';

/** The tint of a row or field that was changed and is not applied yet. */
export const CHANGED_TINT = 'bg-section-items-bg/50';

/** A value that no longer holds, struck through next to the new one. */
export function OldValue({ children, className }: { children: ReactNode; className?: string }) {
  return <del className={cn('text-muted-fg num text-xs', className)}>{children}</del>;
}

/** "was 2" under a changed field. */
export function WasValue({ value, className }: { value: string; className?: string }) {
  const t = useT();
  return (
    <span className={cn('text-section-items-fg text-xs', className)}>{t(m.was, { value })}</span>
  );
}
