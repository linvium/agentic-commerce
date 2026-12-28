import type { LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useFormState, type Control } from 'react-hook-form';
import { IconTile, type SectionHue } from '../detail';
import { useT } from '../i18n';
import { cn } from '../ui';
import { formMessages } from './messages';

/** Dirty state and error count of the fields inside one card (12.8: dot and badge on the header). */
export function useCardState(control: Control<never>, fields: readonly string[]) {
  const { dirtyFields, errors } = useFormState({ control });
  const inside = (name: string) =>
    fields.some((field) => name === field || name.startsWith(`${field}.`));
  const dirty = fields.some((field) => {
    const value = (dirtyFields as Record<string, unknown>)[field];
    return value !== undefined && value !== false && JSON.stringify(value) !== '{}';
  });
  const errorCount = Object.keys(errors).filter(inside).length;
  return { dirty, errorCount };
}

type CardProps = {
  title: string;
  description?: string;
  /** Names of the form fields inside the card; the header shows their dirty and error state. */
  fields?: readonly string[];
  control?: Control;
  collapsible?: boolean;
  /** Controlled collapse state (a remembered preference); `collapsible` is implied. */
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  /** A chip after the title of a section (how many it holds). */
  count?: ReactNode;
  /** Buttons at the end of the header row. */
  actions?: ReactNode;
  /**
   * A section of a record page (design README §11): a header band with the icon tile of its hue,
   * and the content below it.
   */
  section?: { hue: SectionHue; icon: LucideIcon };
  /** The anchor of the section, for in-page navigation. */
  id?: string;
  children: ReactNode;
};

function CardHeader({
  title,
  dirty,
  errorCount,
  collapsed,
  onToggle,
  actions,
  count,
}: {
  title: string;
  count?: ReactNode;
  dirty: boolean;
  errorCount: number;
  collapsed: boolean | null;
  onToggle: () => void;
  actions?: ReactNode;
}) {
  const t = useT();
  return (
    <div className="flex items-center gap-2">
      <h2 className="text-sm font-semibold">{title}</h2>
      {count === undefined ? null : (
        <span className="bg-subtle num rounded-full px-2 text-xs">{count}</span>
      )}
      <span className="flex-1" />
      {dirty ? (
        <span
          role="img"
          aria-label={t(formMessages.cardChanged)}
          className="bg-warn-dot size-2 rounded-full"
        />
      ) : null}
      {errorCount > 0 ? (
        <span className="bg-bad-bg text-bad-fg rounded-full px-2 text-xs">
          {t(formMessages.cardErrors, { count: errorCount })}
        </span>
      ) : null}
      {collapsed === null ? null : (
        <button
          type="button"
          aria-expanded={!collapsed}
          className="text-muted-fg text-xs underline"
          onClick={onToggle}
        >
          {t(collapsed ? formMessages.expand : formMessages.collapse)}
        </button>
      )}
      {actions}
    </div>
  );
}

function StatefulHeader(props: {
  control: Control;
  fields: readonly string[];
  title: string;
  collapsed: boolean | null;
  onToggle: () => void;
  actions?: ReactNode;
  count?: ReactNode;
}) {
  const state = useCardState(props.control as unknown as Control<never>, props.fields);
  return (
    <CardHeader
      title={props.title}
      dirty={state.dirty}
      errorCount={state.errorCount}
      collapsed={props.collapsed}
      onToggle={props.onToggle}
      actions={props.actions}
      count={props.count}
    />
  );
}

/** A page card: title, optional description, content; optionally collapsible (12.8). */
export function Card({
  title,
  description,
  fields,
  control,
  collapsible = false,
  collapsed: controlled,
  onCollapsedChange,
  actions,
  count,
  section,
  id,
  children,
}: CardProps) {
  const [own, setOwn] = useState(false);
  const collapsed = controlled ?? own;
  const toggle = () => {
    if (controlled === undefined) setOwn(!collapsed);
    onCollapsedChange?.(!collapsed);
  };
  const state = collapsible || controlled !== undefined ? collapsed : null;
  const header =
    control && fields ? (
      <StatefulHeader
        control={control}
        fields={fields}
        title={title}
        collapsed={state}
        onToggle={toggle}
        actions={actions}
        count={count}
      />
    ) : (
      <CardHeader
        title={title}
        dirty={false}
        errorCount={0}
        collapsed={state}
        onToggle={toggle}
        actions={actions}
        count={count}
      />
    );
  const content = (
    <>
      {description ? <p className="text-muted-fg text-sm">{description}</p> : null}
      {collapsed ? null : children}
    </>
  );
  if (section) {
    // No `overflow-hidden`: a picker's list may reach past the card.
    return (
      <section id={id} className="surface-card scroll-mt-28 text-sm" aria-label={title}>
        <div
          className={cn(
            'bg-panel flex items-center gap-2.5 rounded-t-[inherit] px-4 py-2.5',
            collapsed ? 'rounded-b-[inherit]' : 'border-border border-b',
          )}
        >
          <IconTile icon={section.icon} hue={section.hue} />
          <div className="min-w-0 flex-1">{header}</div>
        </div>
        {collapsed && !description ? null : (
          <div className="flex flex-col gap-3 p-4">{content}</div>
        )}
      </section>
    );
  }
  return (
    <section
      id={id}
      className="bg-panel border-border in-[.surface-canvas]:surface-card flex flex-col gap-3 rounded-lg border p-4"
      aria-label={title}
    >
      {header}
      {content}
    </section>
  );
}
