import { Check, type LucideIcon } from 'lucide-react';
import { cn } from '../ui';

export type ProgressState = 'done' | 'next' | 'upcoming' | 'stopped';

export type ProgressStep = {
  key: string;
  label: string;
  detail?: string | undefined;
  state: ProgressState;
  icon: LucideIcon;
};

const MARKER: Record<ProgressState, string> = {
  done: 'bg-ok-fg text-bg',
  next: 'bg-warn-bg text-warn-fg border-2 border-warn-dot',
  upcoming: 'bg-subtle text-muted-fg border-2 border-border-strong',
  stopped: 'bg-bad-bg text-bad-fg border-2 border-bad-dot',
};
/** The line that leads into a step has the colour of that step. */
const LINE: Record<ProgressState, string> = {
  done: 'bg-ok-dot',
  next: 'bg-warn-dot',
  upcoming: 'bg-border',
  stopped: 'bg-bad-dot',
};
const LABEL: Record<ProgressState, string> = {
  done: 'font-semibold',
  next: 'font-semibold text-warn-fg',
  upcoming: 'font-medium text-muted-fg',
  stopped: 'font-semibold text-bad-fg',
};

/** Where a record stands: done steps green, the next one amber, the rest grey. */
export function ProgressStrip({ label, steps }: { label: string; steps: readonly ProgressStep[] }) {
  return (
    <ol
      aria-label={label}
      className="surface-card flex px-2 py-3.5 text-sm max-sm:flex-col max-sm:gap-3 max-sm:px-4"
    >
      {steps.map((step, index) => {
        const after = steps[index + 1];
        const Icon = step.state === 'done' ? Check : step.icon;
        return (
          <li
            key={step.key}
            data-state={step.state}
            aria-current={step.state === 'next' ? 'step' : undefined}
            className="relative flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center max-sm:flex-row max-sm:text-left"
          >
            {after ? (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute top-3.5 left-1/2 h-0.5 w-full max-sm:hidden',
                  LINE[after.state],
                )}
              />
            ) : null}
            <span
              className={cn(
                'relative flex size-7 shrink-0 items-center justify-center rounded-full',
                MARKER[step.state],
              )}
            >
              <Icon aria-hidden="true" className="size-4" />
            </span>
            <span className={LABEL[step.state]}>{step.label}</span>
            {step.detail ? <span className="text-muted-fg text-xs">{step.detail}</span> : null}
          </li>
        );
      })}
    </ol>
  );
}
