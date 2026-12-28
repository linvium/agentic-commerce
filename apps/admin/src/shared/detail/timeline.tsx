import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../ui';
import { HUE_TINT, type SectionHue } from './hues';

/** `bad` is for what failed or was cancelled; everything else takes its section's hue. */
export type TimelineHue = SectionHue | 'bad';

export function Timeline({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ol aria-label={label} className="px-4 pt-1.5 pb-2.5">
      {children}
    </ol>
  );
}

/** The day the entries under it happened. */
export function TimelineDay({ children }: { children: ReactNode }) {
  return <li className="text-muted-fg pt-2 pb-1 text-xs font-medium">{children}</li>;
}

/** One event: a round icon on a line that joins it to the next, the text, and the time. */
export function TimelineEntry({
  icon: Icon,
  hue,
  title,
  time,
  dateTime,
  last = false,
  children,
}: {
  icon: LucideIcon;
  hue: TimelineHue;
  title: ReactNode;
  time: string;
  dateTime: string;
  last?: boolean;
  children?: ReactNode;
}) {
  return (
    <li className="relative flex gap-3 py-2">
      {last ? null : (
        <span aria-hidden="true" className="bg-border absolute top-9 -bottom-2 left-3.25 w-0.5" />
      )}
      <span
        className={cn(
          'flex size-7 shrink-0 items-center justify-center rounded-full',
          hue === 'bad' ? 'bg-bad-bg text-bad-fg' : HUE_TINT[hue],
        )}
      >
        <Icon aria-hidden="true" className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">{title}</div>
        {children}
      </div>
      <time dateTime={dateTime} className="text-muted-fg num shrink-0">
        {time}
      </time>
    </li>
  );
}
