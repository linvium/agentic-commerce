import type { ReactNode } from 'react';
import { useT } from '../i18n';
import { Button, cn, PageHeader, StatusBadge } from '../ui';
import { editBlockMessages as m } from './messages';

type EditPageHeaderProps = {
  title: string;
  back: { label: string; href: string; onBack: () => void };
  /** How many changes are not applied yet; no chip at 0. */
  changes: number;
  discard: { label: string; onClick: () => void; disabled?: boolean };
  /** The one primary action of an edit page. */
  submit: { label: string; onClick: () => void; disabled?: boolean };
};

/** The header of an edit page: way back, what is edited, how much changed, discard and apply. */
export function EditPageHeader({ title, back, changes, discard, submit }: EditPageHeaderProps) {
  const t = useT();
  return (
    <PageHeader
      title={title}
      back={back}
      actions={
        <>
          <Button disabled={discard.disabled} onClick={discard.onClick}>
            {discard.label}
          </Button>
          <Button variant="primary" disabled={submit.disabled} onClick={submit.onClick}>
            {submit.label}
          </Button>
        </>
      }
    >
      {changes > 0 ? (
        <StatusBadge tone="info">{t(m.unsaved, { count: changes })}</StatusBadge>
      ) : null}
    </PageHeader>
  );
}

/**
 * The body of an edit page: the form sections on the left and a summary rail that stays in view
 * while the form scrolls. Below `lg` the rail stacks under the form. The columns are those of
 * `DetailPageBody`, so `DetailPageSkeleton` is its skeleton.
 */
export function EditPageBody({
  top,
  main,
  rail,
  className,
}: {
  /** Across both columns: the notice, errors. */
  top?: ReactNode;
  main: ReactNode;
  rail: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-4 p-4 md:p-6', className)}>
      {top}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-4">{main}</div>
        {/* Sticky under the page header; a rail taller than the window scrolls by itself. */}
        <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-16 lg:max-h-[calc(100dvh-5rem)] lg:overflow-y-auto">
          {rail}
        </div>
      </div>
    </div>
  );
}
