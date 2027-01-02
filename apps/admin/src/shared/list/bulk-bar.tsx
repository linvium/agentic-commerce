import type { ApiClientOptions } from '@commerce/api-client';
import { ChevronDown, MoreHorizontal, X, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAccess } from '../access';
import { useT } from '../i18n';
import {
  Button,
  cn,
  ConfirmDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Tooltip,
} from '../ui';
import { bulkIcon } from './bulk-icons';
import type { AnyListDefinition, BulkActionDef, BulkRequest, ListRow } from './definition';
import { listMessages } from './messages';

const MAX_SYNC = 100;
/** Actions shown as buttons; the rest is under "More". */
const INLINE_ACTIONS = 3;
/** Below this width of the list the bar shows icons only, so that it never wraps. */
const COMPACT_BELOW = 896;

/** A callback ref that reports the width of the element it is on. */
function observeWidth(report: (width: number) => void) {
  return (element: HTMLElement | null) => {
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) report(entry.contentRect.width);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  };
}
/** BR-F25-06: typed confirmation above this many entities in production. */
const TYPED_CONFIRMATION_ABOVE = 10;

type BulkBarProps = {
  definition: AnyListDefinition;
  selectedIds: readonly string[];
  allMatching: boolean;
  /** Matching rows when the list reported a total; "select all matching" needs it. */
  totalMatching: number | undefined;
  pageFullySelected: boolean;
  pageRowCount: number;
  filterText: string | undefined;
  extra: Readonly<Record<string, unknown>> | undefined;
  /** The selected rows of the current page, for module dialogs. */
  rows: readonly ListRow[];
  search: string | undefined;
  channel: string | undefined;
  environmentType: string;
  api: ApiClientOptions;
  formatNumber: (value: number) => string;
  onSelectAllMatching: () => void;
  onClear: () => void;
  onDone: () => void;
};

type Notice = { tone: 'ok' | 'bad'; text: string };

/** Sticky bar for a selection: permission-filtered actions, "select all matching", confirmations (12.5). */
export function BulkBar({
  definition,
  selectedIds,
  allMatching,
  totalMatching,
  pageFullySelected,
  pageRowCount,
  filterText,
  extra,
  rows,
  search,
  channel,
  environmentType,
  api,
  formatNumber,
  onSelectAllMatching,
  onClear,
  onDone,
}: BulkBarProps) {
  const t = useT();
  const { can } = useAccess();
  const [pending, setPending] = useState<BulkActionDef | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [dialogAction, setDialogAction] = useState<BulkActionDef | null>(null);
  const actions = (definition.bulkActions ?? []).filter(
    (action) =>
      can(action.permission) &&
      !(allMatching && action.idsOnly) &&
      (action.selectionSize === undefined || action.selectionSize === selectedIds.length),
  );
  const [width, setWidth] = useState<number | null>(null);
  const [measure] = useState(() => observeWidth(setWidth));
  const compact = width !== null && width < COMPACT_BELOW;
  const open = selectedIds.length > 0 || allMatching;

  // Esc clears the selection, unless something above the list takes it first.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const target = event.target as HTMLElement;
      if (target.closest('input,textarea,[role="dialog"],[role="menu"],[role="listbox"]')) return;
      if (pending) setPending(null);
      else onClear();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, pending, onClear]);

  const count = allMatching ? (totalMatching ?? selectedIds.length) : selectedIds.length;
  if (selectedIds.length === 0 && !allMatching) return notice ? <Status notice={notice} /> : null;

  const request: BulkRequest = allMatching
    ? { kind: 'all_matching', filter: filterText, search, channel, extra }
    : { kind: 'ids', ids: selectedIds };

  const run = async (action: BulkActionDef) => {
    const name = t(action.label);
    try {
      if (!action.run) return;
      const outcome = await action.run(request, { api });
      setNotice({
        tone: 'ok',
        text: t(outcome.status === 'job' ? listMessages.bulkJob : listMessages.bulkDone, {
          action: name,
        }),
      });
      onDone();
    } catch {
      setNotice({ tone: 'bad', text: t(listMessages.bulkFailed, { action: name }) });
    }
  };

  const typed =
    pending?.destructive === true &&
    environmentType === 'production' &&
    count > TYPED_CONFIRMATION_ABOVE;
  const showSelectAll =
    !allMatching &&
    pageFullySelected &&
    totalMatching !== undefined &&
    totalMatching > pageRowCount;

  const choose = (action: BulkActionDef) => {
    setNotice(null);
    if (action.dialog) setDialogAction(action);
    else if (action.destructive) setPending(action);
    else void run(action);
  };
  // Deleting stands apart at the right; without one, the last destructive action does.
  const destructive = actions.filter((action) => action.destructive);
  const apart =
    destructive.find((action) => action.key === 'delete' || action.key === 'purge') ??
    destructive.at(-1);
  const others = actions.filter((action) => action !== apart);
  // Destructive actions never sit beside the everyday ones: they end up in the menu.
  const inline = others.filter((action) => !action.destructive).slice(0, INLINE_ACTIONS);
  const overflow = others.filter((action) => !inline.includes(action));
  const asking = pending !== null && !typed;
  const countText = allMatching
    ? t(listMessages.allMatchingSelected, { count: formatNumber(count) })
    : t(listMessages.selected, { count: formatNumber(count) });

  return (
    <>
      <div
        ref={measure}
        className="pointer-events-none absolute inset-x-2 bottom-16 z-20 flex justify-center"
      >
        <section
          aria-label={t(listMessages.bulkBar)}
          className={cn(
            'bg-inverse-bg text-inverse-fg pointer-events-auto flex h-12 max-w-full items-center gap-1 rounded-lg px-1.5 text-sm whitespace-nowrap',
            asking ? 'ring-bad-dot shadow-lg ring-1' : 'glow-bulk-bar',
          )}
        >
          {asking ? (
            <InlineConfirm
              question={
                allMatching
                  ? t(listMessages.bulkConfirmTitle, { action: t(pending.label) })
                  : t(listMessages.bulkConfirmCount, {
                      action: t(pending.label),
                      count: formatNumber(count),
                    })
              }
              confirmLabel={t(pending.label)}
              icon={bulkIcon(pending.key)}
              onCancel={() => {
                setPending(null);
              }}
              onConfirm={() => {
                setPending(null);
                void run(pending);
              }}
            />
          ) : (
            <>
              <BarButton
                icon={X}
                label={t(listMessages.clearSelection)}
                iconOnly
                onClick={onClear}
              />
              <span className="bg-accent glow-selected rounded-full px-2.5 py-0.5 text-xs font-medium text-white">
                <span className={compact ? 'sr-only' : undefined}>{countText}</span>
                {compact ? <span aria-hidden="true">{formatNumber(count)}</span> : null}
              </span>
              {showSelectAll ? (
                <Button
                  variant="ghost"
                  className="text-inverse-fg h-9 underline hover:bg-white/10"
                  onClick={onSelectAllMatching}
                >
                  {t(listMessages.selectAllMatching, { count: formatNumber(totalMatching) })}
                </Button>
              ) : null}
              {inline.length > 0 || overflow.length > 0 ? <Divider /> : null}
              {inline.map((action) => (
                <BarButton
                  key={action.key}
                  icon={bulkIcon(action.key)}
                  label={t(action.label)}
                  iconOnly={compact}
                  onClick={() => {
                    choose(action);
                  }}
                />
              ))}
              {overflow.length > 0 ? (
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      aria-label={t(listMessages.moreActions)}
                      className={cn(
                        'text-inverse-fg h-9 hover:bg-white/10 data-[state=open]:bg-white/10',
                        compact && 'w-9 px-0',
                      )}
                    >
                      {compact ? (
                        <MoreHorizontal aria-hidden="true" className="size-4" />
                      ) : (
                        <>
                          {t(listMessages.more)}
                          <ChevronDown aria-hidden="true" className="size-4" />
                        </>
                      )}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" side="top">
                    {overflow.map((action) => {
                      const Icon = bulkIcon(action.key);
                      return (
                        <DropdownMenuItem
                          key={action.key}
                          destructive={action.destructive === true}
                          onSelect={() => {
                            choose(action);
                          }}
                        >
                          <Icon aria-hidden="true" className="size-4" />
                          {t(action.label)}
                        </DropdownMenuItem>
                      );
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
              {apart ? (
                <>
                  <Divider />
                  <BarButton
                    icon={bulkIcon(apart.key)}
                    label={t(apart.label)}
                    iconOnly={compact}
                    destructive
                    onClick={() => {
                      choose(apart);
                    }}
                  />
                </>
              ) : null}
            </>
          )}
        </section>
      </div>
      {notice ? <Status notice={notice} /> : null}
      {dialogAction?.dialog
        ? dialogAction.dialog({
            request,
            rows,
            count,
            api,
            onClose: () => {
              setDialogAction(null);
            },
            onDone: () => {
              setDialogAction(null);
              onDone();
            },
          })
        : null}
      {pending && typed ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) setPending(null);
          }}
          destructive
          title={t(listMessages.bulkConfirmTitle, { action: t(pending.label) })}
          body={
            allMatching
              ? t(listMessages.bulkConfirmBodyAll)
              : t(listMessages.bulkConfirmBody, { count: formatNumber(count) })
          }
          confirmLabel={t(pending.label)}
          typedPhrase={t(listMessages.deletePhrase)}
          onConfirm={() => {
            void run(pending);
          }}
        />
      ) : null}
    </>
  );
}

function Divider() {
  return <span aria-hidden="true" className="bg-inverse-fg/20 mx-1 h-5.5 w-px shrink-0" />;
}

/** A button of the inverse bar; icon-only ones say what they do in a tooltip. */
function BarButton({
  icon: Icon,
  label,
  iconOnly,
  destructive = false,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  iconOnly: boolean;
  destructive?: boolean;
  onClick: () => void;
}) {
  const button = (
    <Button
      variant="ghost"
      aria-label={iconOnly ? label : undefined}
      className={cn(
        'h-9 hover:bg-white/10',
        iconOnly && 'w-9 px-0',
        destructive
          ? 'text-bulk-danger bg-bulk-danger/15 hover:bg-bulk-danger/25'
          : 'text-inverse-fg',
      )}
      onClick={onClick}
    >
      <Icon aria-hidden="true" className="size-4" />
      {iconOnly ? null : label}
    </Button>
  );
  return iconOnly ? <Tooltip content={label}>{button}</Tooltip> : button;
}

/** A destructive action asks in the bar itself (BR-F25-06: the simple confirmation). */
function InlineConfirm({
  question,
  confirmLabel,
  icon: Icon,
  onCancel,
  onConfirm,
}: {
  question: string;
  confirmLabel: string;
  icon: LucideIcon;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useT();
  return (
    <div role="alertdialog" aria-label={question} className="flex items-center gap-1">
      <span className="px-2.5 font-medium">{question}</span>
      <Button
        variant="ghost"
        // The question replaces the button that was pressed: focus moves to the safe answer.
        ref={(element: HTMLButtonElement | null) => {
          element?.focus();
        }}
        className="text-inverse-fg h-9 bg-white/10 hover:bg-white/20"
        onClick={onCancel}
      >
        {t(listMessages.cancel)}
      </Button>
      <Button variant="danger" className="h-9" onClick={onConfirm}>
        <Icon aria-hidden="true" className="size-4" />
        {confirmLabel}
      </Button>
    </div>
  );
}

function Status({ notice }: { notice: Notice }) {
  return (
    <p
      role={notice.tone === 'bad' ? 'alert' : 'status'}
      className={`bg-bg border-border absolute bottom-16 left-1/2 z-20 -translate-x-1/2 rounded-lg border px-3 py-2 text-sm ${notice.tone === 'bad' ? 'text-bad-fg' : 'text-ok-fg'}`}
    >
      {notice.text}
    </p>
  );
}

export { MAX_SYNC };
