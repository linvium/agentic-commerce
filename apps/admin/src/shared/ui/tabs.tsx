import * as RadixTabs from '@radix-ui/react-tabs';
import type { ComponentProps } from 'react';
import { cn } from './cn';

/** Never wider than its place, so a long track scrolls inside itself. */
export function Tabs({ className, ...props }: ComponentProps<typeof RadixTabs.Root>) {
  return <RadixTabs.Root className={cn('max-w-full min-w-0', className)} {...props} />;
}

/** The segmented track of the design: status tabs, section tabs (a saved view each). */
export function TabsList({ className, ...props }: ComponentProps<typeof RadixTabs.List>) {
  return (
    <RadixTabs.List
      className={cn(
        'bg-subtle inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-md p-0.5',
        className,
      )}
      {...props}
    />
  );
}

export function TabsTrigger({ className, ...props }: ComponentProps<typeof RadixTabs.Trigger>) {
  return (
    <RadixTabs.Trigger
      // The tabs here switch a view (a filter in the URL), not panels: no panel to point at.
      aria-controls={undefined}
      // The track scrolls, so it clips a ring drawn outside the tab: this one is drawn inside.
      className={cn(
        'text-muted-fg hover:text-fg data-[state=active]:bg-bg data-[state=active]:text-fg focus-visible:shadow-[inset_0_0_0_2px_var(--accent)]! inline-flex h-6 items-center gap-1.5 rounded-sm px-2.5 text-xs font-medium whitespace-nowrap data-[state=active]:shadow-[var(--lift)]',
        className,
      )}
      {...props}
    />
  );
}
