import type { EventType } from '@commerce/contracts';

export type EventGroup = {
  /** The first part of the event names: `order` of `order.created`. */
  key: string;
  /** Subscribes the whole group, also events added later. */
  wildcard: string;
  events: EventType[];
};

/** The events a webhook can subscribe to, by the first part of their name. */
export function eventGroups(events: readonly EventType[], query = ''): EventGroup[] {
  const text = query.trim().toLowerCase();
  const groups = new Map<string, EventType[]>();
  for (const event of events) {
    if (!event.is_webhook_subscribable) continue;
    if (!event.type.includes(text) && !event.description.toLowerCase().includes(text)) continue;
    const key = event.type.split('.')[0] as string;
    groups.set(key, [...(groups.get(key) ?? []), event]);
  }
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, members]) => ({ key, wildcard: `${key}.*`, events: members }));
}

/** Whether a wildcard among the chosen ones already covers the event; never a sensitive one. */
export const isCovered = (event: EventType, chosen: ReadonlySet<string>): boolean =>
  !event.is_sensitive && (chosen.has('*') || chosen.has(`${event.type.split('.')[0] ?? ''}.*`));

/** Chooses or removes an entry; a wildcard takes the place of what it covers. */
export function toggleEvent(
  chosen: readonly string[],
  entry: string,
  on: boolean,
  events: readonly EventType[],
): string[] {
  if (!on) return chosen.filter((other) => other !== entry);
  if (!entry.endsWith('*')) return [...chosen, entry];
  const sensitive = new Set(
    events.filter((event) => event.is_sensitive).map((event) => event.type),
  );
  const prefix = entry.slice(0, -1);
  return [...chosen.filter((other) => sensitive.has(other) || !other.startsWith(prefix)), entry];
}

/** An event the wildcard would bring that the person may not receive. */
export const allHeld = (events: readonly EventType[], held: ReadonlySet<string>): boolean =>
  events.every((event) => event.is_sensitive || held.has(event.required_permission));
