import * as Dialog from '@radix-ui/react-dialog';
import { useQuery } from '@tanstack/react-query';
import { Command } from 'cmdk';
import { Search } from 'lucide-react';
import { useEffect, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  composePalette,
  parseQuery,
  type PaletteEntry,
  type PaletteSection,
  type PaletteVisit,
} from '../../shared/command';
import { useT } from '../../shared/i18n';
import { useDebounced } from '../../shared/inputs/use-debounced';
import { Kbd } from '../../shared/ui';
import { commandMessages } from '../command-messages';
import { shellMessages } from '../messages';

/** Kept for the existing tests and callers: an entry is a `PaletteEntry` now. */
export type CommandEntry = PaletteEntry;

type CommandPaletteProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recents: readonly PaletteEntry[];
  navigation: readonly PaletteEntry[];
  actions: readonly PaletteEntry[];
  /** The search over orders, customers, products and the rest (F22 `admin_search.query`). */
  searchEntities?: ((text: string) => Promise<readonly PaletteEntry[]>) | undefined;
  /** What the search is limited to, so results of one environment never show in another. */
  searchScope?: string | undefined;
  /** Where to continue a search that found nothing: links to the list pages. */
  searchIn?: (text: string) => readonly PaletteEntry[];
  /** Called when an entity result opens, to record it as a recent visit. */
  onVisit?: (visit: PaletteVisit) => void;
};

/** ⌘K / Ctrl+K opens the palette from anywhere (design README §5: Command, cmdk). */
export function useCommandShortcut(onOpen: () => void): void {
  // A key listener is outside React: subscribe with the component and drop it with it.
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        onOpen();
      }
    };
    document.addEventListener('keydown', listener);
    return () => {
      document.removeEventListener('keydown', listener);
    };
  }, [onOpen]);
}

const ITEM_CLASS =
  'data-[selected=true]:bg-subtle flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm';
const GROUP_CLASS =
  '[&_[cmdk-group-heading]]:text-muted-fg [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase';

/**
 * The global palette (F25 12.12, §8.4): search everything, `>` for actions, `/` for pages. Ranking
 * and grouping are `composePalette`; Enter opens, ⌘/Ctrl+Enter opens in a new tab, Tab moves to the
 * next group.
 */
export function CommandPalette(props: CommandPaletteProps) {
  const t = useT();
  return (
    <Dialog.Root open={props.open} onOpenChange={props.onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content
          aria-describedby={undefined}
          className="bg-bg border-border fixed top-4 left-1/2 z-50 w-[40rem] max-w-[calc(100vw-2rem)] -translate-x-1/2 overflow-hidden rounded-lg border shadow-xl sm:top-[15%]"
        >
          <Dialog.Title className="sr-only">{t(shellMessages.commandPalette)}</Dialog.Title>
          <PaletteBody {...props} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** One letter would find almost everything; one digit can be the number of an order. */
const isSearchable = (text: string) => text.length >= 2 || /^\d$/.test(text);

function PaletteBody({
  onOpenChange,
  recents,
  navigation,
  actions,
  searchEntities,
  searchScope,
  searchIn,
  onVisit,
}: CommandPaletteProps) {
  const t = useT();
  // The body mounts with the dialog, so every opening starts with an empty box.
  const [query, setQuery] = useState('');
  // The highlighted entry, and which one was first then: results that arrive later go above the
  // pages, and whoever has not moved off the first entry stays on the first.
  const [highlight, setHighlight] = useState({ id: '', first: '' });
  const { mode, text } = parseQuery(query);
  const debounced = useDebounced(text, 150);
  const remote = useQuery({
    queryKey: ['palette-search', searchScope, debounced],
    queryFn: () => searchEntities?.(debounced) ?? Promise.resolve([]),
    enabled: searchEntities !== undefined && mode === 'search' && isSearchable(debounced),
    retry: false,
    staleTime: 30_000,
  });
  const entities = mode === 'search' && isSearchable(text) ? (remote.data ?? []) : [];

  const composed = composePalette(query, {
    recents,
    entities,
    navigation,
    actions,
    headings: {
      recent: t(commandMessages.recent),
      navigation: t(commandMessages.pages),
      action: t(commandMessages.actions),
      suggested: t(commandMessages.suggested),
    },
  });
  const searching =
    mode === 'search' && isSearchable(text) && (remote.isFetching || debounced !== text);
  const nothing = composed.length === 0 && text !== '' && mode === 'search' && !searching;
  const fallback = nothing ? (searchIn?.(text) ?? []) : [];
  const sections: PaletteSection[] = fallback.length
    ? [
        {
          key: 'search_in',
          heading: t(commandMessages.noResults, { query: text }),
          entries: fallback,
        },
      ]
    : composed;
  const flat = sections.flatMap((section) => section.entries);
  const first = flat[0]?.id ?? '';
  const value = highlight.id === highlight.first ? first : highlight.id;
  const setValue = (id: string) => {
    setHighlight({ id, first });
  };

  function choose(entry: PaletteEntry) {
    onOpenChange(false);
    if (entry.visit) onVisit?.(entry.visit);
    entry.run();
  }

  function onKeyDown(event: ReactKeyboardEvent) {
    const current = flat.find((entry) => entry.id === value);
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      if (current?.href) {
        window.open(current.href, '_blank', 'noopener');
        onOpenChange(false);
      }
    } else if (event.key === 'Tab' && sections.length > 0) {
      event.preventDefault();
      const at = sections.findIndex((section) =>
        section.entries.some((entry) => entry.id === value),
      );
      const step = event.shiftKey ? -1 : 1;
      const next = sections[(at + step + sections.length) % sections.length];
      const target = next?.entries[0];
      if (target) setValue(target.id);
    }
  }

  return (
    <Command
      label={t(shellMessages.commandPalette)}
      shouldFilter={false}
      value={value}
      onValueChange={setValue}
      onKeyDown={onKeyDown}
    >
      <div className="border-border flex items-center gap-2 border-b px-3">
        <Search aria-hidden="true" className="text-muted-fg size-4" />
        <Command.Input
          value={query}
          onValueChange={setQuery}
          placeholder={t(commandMessages.placeholder)}
          className="h-11 flex-1 bg-transparent text-sm outline-none focus-visible:shadow-none!"
        />
      </div>
      <Command.List className="max-h-96 overflow-y-auto p-1">
        {nothing && fallback.length === 0 ? (
          <div role="status" className="text-muted-fg px-3 py-6 text-center text-sm">
            {t(commandMessages.noResults, { query: text })}
          </div>
        ) : null}
        {searching && sections.length === 0 ? (
          <div role="status" className="text-muted-fg px-3 py-6 text-center text-sm">
            {t(commandMessages.searching)}
          </div>
        ) : null}
        {sections.map((section) => (
          <Command.Group key={section.key} heading={section.heading} className={GROUP_CLASS}>
            {section.entries.map((entry) => (
              <Command.Item
                key={entry.id}
                value={entry.id}
                onSelect={() => {
                  choose(entry);
                }}
                className={ITEM_CLASS}
              >
                <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-2">
                  <span className="truncate sm:flex-1">{entry.label}</span>
                  {entry.subtitle ? (
                    <span className="text-muted-fg truncate text-xs">{entry.subtitle}</span>
                  ) : null}
                </span>
                {entry.hint ? <Kbd>{entry.hint}</Kbd> : null}
              </Command.Item>
            ))}
          </Command.Group>
        ))}
      </Command.List>
      <div className="border-border text-muted-fg hidden items-center justify-between gap-3 border-t px-3 py-1.5 text-xs sm:flex">
        <span>{t(commandMessages.modeHint, { actions: '>', pages: '/' })}</span>
        <span>
          {t(commandMessages.footerKeys, {
            open: t(commandMessages.keyOpen),
            newTab: '⌘↵',
            cycle: t(commandMessages.keyCycle),
          })}
        </span>
      </div>
    </Command>
  );
}
