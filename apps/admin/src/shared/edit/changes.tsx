import { ListChecks, Undo2, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { IconTile, SectionCard, type SectionHue } from '../detail';
import { useT } from '../i18n';
import { Button, Tooltip } from '../ui';
import { editBlockMessages as m } from './messages';

export type EditChange = {
  id: string;
  /** The section the change belongs to. */
  icon: LucideIcon;
  hue: SectionHue;
  /** What changed, in one line; it also names the undo button. */
  title: string;
  /** Which record it concerns. */
  detail?: ReactNode;
  onUndo: () => void;
};

/** Every change that is not applied yet, each with its undo, and what applies them below. */
export function ChangesCard({
  changes,
  busy = false,
  children,
}: {
  changes: readonly EditChange[];
  busy?: boolean;
  /** Under the list: apply options and the primary action again. */
  children?: ReactNode;
}) {
  const t = useT();
  return (
    <SectionCard
      hue="neutral"
      icon={ListChecks}
      title={t(m.changes)}
      count={changes.length > 0 ? <span className="num">{changes.length}</span> : null}
      className="shrink-0"
    >
      {changes.length === 0 ? (
        <p className="text-muted-fg px-4 py-3">{t(m.none)}</p>
      ) : (
        <ul aria-label={t(m.changes)}>
          {changes.map((change) => (
            <li
              key={change.id}
              className="border-border flex items-start gap-2.5 border-b px-4 py-2.5 last:border-b-0"
            >
              <IconTile icon={change.icon} hue={change.hue} className="size-6 rounded-full" />
              <div className="min-w-0 flex-1">
                <p className="font-medium break-words">{change.title}</p>
                {change.detail ? (
                  <p className="text-muted-fg break-words">{change.detail}</p>
                ) : null}
              </div>
              <Tooltip content={t(m.undo, { change: change.title })}>
                <Button
                  size="icon"
                  className="size-7"
                  disabled={busy}
                  aria-label={t(m.undo, { change: change.title })}
                  onClick={change.onUndo}
                >
                  <Undo2 aria-hidden="true" className="size-3.5" />
                </Button>
              </Tooltip>
            </li>
          ))}
        </ul>
      )}
      {children ? (
        <div className="border-border bg-panel flex flex-col gap-2 border-t px-4 py-3">
          {children}
        </div>
      ) : null}
    </SectionCard>
  );
}
