import type { LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { cn } from '../ui';
import { HUE_TINT, type SectionHue } from './hues';

/** The tinted square with the icon of a section. */
export function IconTile({
  icon: Icon,
  hue,
  className,
}: {
  icon: LucideIcon;
  hue: SectionHue;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'flex size-7 shrink-0 items-center justify-center rounded-md',
        HUE_TINT[hue],
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-4" />
    </span>
  );
}

type SectionCardProps = {
  hue: SectionHue;
  icon: LucideIcon;
  title: string;
  /** How much is in the section ("2 units", "3 events"). */
  count?: ReactNode;
  /** At the right of the header: a status chip, a link. */
  aside?: ReactNode;
  /** Without children the card is one compact row: tile, title, aside. */
  children?: ReactNode;
  className?: string;
};

/** A section of a detail page: a white card with a header band of its own hue. */
export function SectionCard({
  hue,
  icon,
  title,
  count,
  aside,
  children,
  className,
}: SectionCardProps) {
  const id = useId();
  const open = children !== undefined && children !== null && children !== false;
  return (
    <section aria-labelledby={id} className={cn('surface-card overflow-hidden text-sm', className)}>
      <div
        className={cn(
          'bg-panel flex flex-wrap items-center gap-2.5 px-4 py-2.5',
          open && 'border-border border-b',
        )}
      >
        <IconTile icon={icon} hue={hue} />
        <h2 id={id} className="font-semibold">
          {title}
        </h2>
        {count ? <span className="text-muted-fg">{count}</span> : null}
        {aside ? <div className="ml-auto flex items-center gap-2">{aside}</div> : null}
      </div>
      {open ? children : null}
    </section>
  );
}
