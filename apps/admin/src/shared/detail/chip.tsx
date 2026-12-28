import type { ReactNode } from 'react';
import { cn } from '../ui';
import { HUE_TINT, type SectionHue } from './hues';

/** A small tinted label: a SKU (`mono`), a variant, a guest marker. Statuses use `StatusBadge`. */
export function Chip({
  hue = 'neutral',
  mono = false,
  className,
  children,
}: {
  hue?: SectionHue;
  mono?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        mono && 'num',
        HUE_TINT[hue],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** How many of a line: solid, so it is read before the prices. */
export function QuantityBadge({ children }: { children: ReactNode }) {
  return (
    <span className="bg-inverse-bg text-inverse-fg num inline-flex h-5.5 min-w-8 items-center justify-center rounded-md px-1.5 font-medium">
      {children}
    </span>
  );
}

/** A person without a picture: their initials in the customer hue. */
export function InitialsAvatar({ name, className }: { name: string; className?: string }) {
  const words = name.split(/[\s@._-]+/).filter(Boolean);
  const initials = [words[0], words.length > 1 ? words.at(-1) : undefined]
    .map((word) => word?.[0] ?? '')
    .join('')
    .toUpperCase();
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-10 shrink-0 items-center justify-center rounded-full font-semibold',
        HUE_TINT.customer,
        className,
      )}
    >
      {initials}
    </span>
  );
}
