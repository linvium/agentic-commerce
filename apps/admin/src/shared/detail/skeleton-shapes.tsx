// The bare shapes, without the "loading" status: the exported skeletons wrap them in one region.
// Each copies the box of what it stands for (same padding, row height), so nothing jumps.
import { cn, Skeleton } from '../ui';

const WIDTHS = ['w-24', 'w-32', 'w-20', 'w-28'] as const;
const widthOf = (index: number) => WIDTHS[index % WIDTHS.length] ?? 'w-24';

/** A line of text: as tall as a 13 px line, the bar in its middle. */
export function TextShape({ className }: { className?: string }) {
  return (
    <span className="flex h-4.5 items-center">
      <Skeleton className={cn('h-3', className)} />
    </span>
  );
}

export function KeyValueRowsShape({ rows }: { rows: number }) {
  return (
    <div className="py-2">
      {Array.from({ length: rows }, (_, index) => (
        // Placeholders have no identity and never reorder.
        <div key={index} className="flex items-center justify-between gap-3 px-4 py-1.5">
          <TextShape className={widthOf(index)} />
          <TextShape className={widthOf(index + 2)} />
        </div>
      ))}
    </div>
  );
}

/** Rows with a picture, two lines and an amount: items, products, variants. */
export function MediaRowsShape({ rows }: { rows: number }) {
  return (
    <div>
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          className="border-border flex items-center gap-3 border-b px-4 py-3 last:border-b-0"
        >
          <Skeleton className="size-12 shrink-0 rounded-md" />
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <TextShape className="w-40 max-w-full" />
            <TextShape className="w-24" />
          </span>
          <TextShape className="w-16" />
        </div>
      ))}
    </div>
  );
}

/** Rows with a round icon and two lines: a timeline, a list of people. */
export function TimelineRowsShape({ rows }: { rows: number }) {
  return (
    <div className="px-4 pt-1.5 pb-2.5">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex gap-3 py-2">
          <Skeleton className="size-7 shrink-0 rounded-full" />
          <span className="flex flex-1 flex-col gap-1">
            <TextShape className={index % 2 === 0 ? 'w-48 max-w-full' : 'w-36'} />
            <TextShape className="w-20" />
          </span>
          <TextShape className="w-10" />
        </div>
      ))}
    </div>
  );
}

export function ProgressShape({ steps }: { steps: number }) {
  return (
    <div className="surface-card flex px-2 py-3.5 text-sm max-sm:flex-col max-sm:gap-3 max-sm:px-4">
      {Array.from({ length: steps }, (_, index) => (
        <div
          key={index}
          className="flex min-w-0 flex-1 flex-col items-center gap-1.5 max-sm:flex-row"
        >
          <Skeleton className="size-7 shrink-0 rounded-full" />
          <TextShape className="w-16" />
          <span className="flex h-4 items-center max-sm:hidden">
            <Skeleton className="h-2.5 w-24" />
          </span>
        </div>
      ))}
    </div>
  );
}

export function FormRowsShape({ rows }: { rows: number }) {
  return (
    <div className="flex flex-col gap-4 p-4">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex flex-col gap-1">
          <TextShape className={widthOf(index)} />
          <Skeleton className="h-8 w-full rounded-md" />
        </div>
      ))}
    </div>
  );
}
