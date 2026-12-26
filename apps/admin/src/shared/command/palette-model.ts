import { bestScore } from './ranking';

export type PaletteKind = 'recent' | 'entity' | 'navigation' | 'action';

/** What opening an entity result should record as a recent visit (`nav.recent`). */
export type PaletteVisit = { entity_type: string; entity_id: string; label: string; route: string };

export type PaletteEntry = {
  id: string;
  kind: PaletteKind;
  label: string;
  /** Section heading; entity results carry their own ("Orders", "Customers"). */
  group: string;
  subtitle?: string;
  /** Right-aligned shortcut hint or entity type. */
  hint?: string;
  /** Other names that match: English aliases, ids. */
  keywords?: readonly string[];
  /** The page it opens, so ⌘Enter can open it in a new tab. */
  href?: string;
  run: () => void;
  /** Offered when the box is empty. */
  suggested?: boolean;
  visit?: PaletteVisit;
  /** The query is its number, code, email, phone or id. */
  exact?: boolean;
};

export type PaletteSection = { key: string; heading: string; entries: readonly PaletteEntry[] };

export type PaletteMode = 'search' | 'actions' | 'goto';

/** `>` lists actions, `/` lists pages, anything else searches everything (F25 §8.4). */
export function parseQuery(raw: string): { mode: PaletteMode; text: string } {
  const trimmed = raw.trimStart();
  if (trimmed.startsWith('>')) return { mode: 'actions', text: trimmed.slice(1).trim() };
  if (trimmed.startsWith('/')) return { mode: 'goto', text: trimmed.slice(1).trim() };
  return { mode: 'search', text: trimmed.trim() };
}

const LIMITS = { recent: 3, recentEmpty: 5, navigation: 5, action: 5, total: 30 } as const;

function matching(entries: readonly PaletteEntry[], text: string): PaletteEntry[] {
  return entries
    .map((entry, index) => ({
      entry,
      index,
      score: bestScore(text, [entry.label, ...(entry.keywords ?? [])]),
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((item) => item.entry);
}

/** Recents are ordered newest first; a match is nudged up by how recent it is. */
function matchingRecents(entries: readonly PaletteEntry[], text: string): PaletteEntry[] {
  return entries
    .map((entry, index) => ({
      entry,
      index,
      score:
        bestScore(text, [entry.label, ...(entry.keywords ?? [])]) *
        (1 + 0.2 * (1 - index / Math.max(entries.length, 1))),
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.entry);
}

type Sources = {
  recents: readonly PaletteEntry[];
  /** Hits of the entity search (F22 `admin_search.query`, or a module's own list search). */
  entities: readonly PaletteEntry[];
  navigation: readonly PaletteEntry[];
  actions: readonly PaletteEntry[];
  headings: { recent: string; navigation: string; action: string; suggested: string };
};

/**
 * Groups and orders the results: kinds with an exact hit → recent → other entity hits → pages →
 * actions; at most 30 in all.
 */
export function composePalette(raw: string, sources: Sources): PaletteSection[] {
  const { mode, text } = parseQuery(raw);
  const { headings } = sources;
  const sections: PaletteSection[] = [];

  if (mode === 'actions') {
    const actions = text === '' ? sources.actions : matching(sources.actions, text);
    return actions.length ? [{ key: 'action', heading: headings.action, entries: actions }] : [];
  }
  if (mode === 'goto') {
    const pages = text === '' ? sources.navigation : matching(sources.navigation, text);
    return pages.length
      ? [{ key: 'navigation', heading: headings.navigation, entries: pages }]
      : [];
  }

  if (text === '') {
    const recents = sources.recents.slice(0, LIMITS.recentEmpty);
    if (recents.length)
      sections.push({ key: 'recent', heading: headings.recent, entries: recents });
    const suggested = sources.actions.filter((entry) => entry.suggested).slice(0, LIMITS.action);
    if (suggested.length) {
      sections.push({ key: 'suggested', heading: headings.suggested, entries: suggested });
    }
    return sections;
  }

  const visitKey = (entry: PaletteEntry) =>
    entry.visit ? `${entry.visit.entity_type}:${entry.visit.entity_id}` : entry.id;
  const byGroup = new Map<string, PaletteEntry[]>();
  for (const entry of sources.entities) {
    byGroup.set(entry.group, [...(byGroup.get(entry.group) ?? []), entry]);
  }
  const groups: PaletteSection[] = [...byGroup].map(([group, entries]) => ({
    key: `entity:${group}`,
    heading: group,
    entries,
  }));
  const isExact = (group: PaletteSection) => group.entries.some((entry) => entry.exact);
  // A recent visit and the same entity among the hits are one entry, in the group that comes first.
  const exact = groups.filter(isExact);
  sections.push(...exact);
  const exactKeys = new Set(exact.flatMap((group) => group.entries.map(visitKey)));
  const recents = matchingRecents(
    sources.recents.filter((entry) => !exactKeys.has(visitKey(entry))),
    text,
  ).slice(0, LIMITS.recent);
  if (recents.length) sections.push({ key: 'recent', heading: headings.recent, entries: recents });
  const recentKeys = new Set(recents.map(visitKey));
  for (const group of groups) {
    const entries = group.entries.filter((entry) => !recentKeys.has(visitKey(entry)));
    if (!isExact(group) && entries.length) sections.push({ ...group, entries });
  }
  const pages = matching(sources.navigation, text).slice(0, LIMITS.navigation);
  if (pages.length)
    sections.push({ key: 'navigation', heading: headings.navigation, entries: pages });
  const actions = matching(sources.actions, text).slice(0, LIMITS.action);
  if (actions.length) sections.push({ key: 'action', heading: headings.action, entries: actions });

  // Cap the total, keeping the order.
  let room: number = LIMITS.total;
  return sections.flatMap((section) => {
    if (room <= 0) return [];
    const entries = section.entries.slice(0, room);
    room -= entries.length;
    return [{ ...section, entries }];
  });
}
