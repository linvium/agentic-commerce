import type { EventType } from '@commerce/contracts';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useId, useState } from 'react';
import { useT } from '../../../shared/i18n';
import { Button, Checkbox, Input } from '../../../shared/ui';
import { allHeld, eventGroups, isCovered, toggleEvent, type EventGroup } from '../lib/events';
import { webhookMessages as m } from '../lib/messages';

type EventPickerProps = {
  catalog: readonly EventType[];
  /** What the person has; an event needs the permission to read its subject (BR-F04-70). */
  held: ReadonlySet<string>;
  value: readonly string[];
  disabled: boolean;
  onChange: (events: string[]) => void;
};

/** §12.3 the events by group, each with "all of them"; a group opens to its single events. */
export function EventPicker({ catalog, held, value, disabled, onChange }: EventPickerProps) {
  const t = useT();
  const [query, setQuery] = useState('');
  const [opened, setOpened] = useState<readonly string[]>([]);
  const chosen = new Set(value);
  const groups = eventGroups(catalog, query);
  const searching = query.trim() !== '';
  const toggle = (entry: string, on: boolean) => {
    onChange(toggleEvent(value, entry, on, catalog));
  };
  // A group wildcard always means the whole group, also while the search hides a part of it.
  const whole = new Map(eventGroups(catalog).map((group) => [group.key, group.events]));
  const everything = [...whole.values()].flat();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="search"
          className="sm:max-w-72"
          aria-label={t(m.form.search)}
          placeholder={t(m.form.search)}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
        />
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={chosen.has('*')}
            disabled={disabled || (!chosen.has('*') && !allHeld(everything, held))}
            onCheckedChange={(on) => {
              toggle('*', on);
            }}
          />
          {t(m.form.allEvents)}
        </label>
        <span role="status" className="text-muted-fg ml-auto text-xs">
          {t(m.form.selected, { count: value.length })}
        </span>
      </div>
      <div className="border-border divide-border max-h-96 divide-y overflow-auto rounded-md border">
        {groups.length === 0 ? (
          <p className="text-muted-fg p-3 text-sm">{t(m.form.noMatch)}</p>
        ) : null}
        {groups.map((group) => (
          <Group
            key={group.key}
            group={group}
            all={whole.get(group.key) ?? []}
            held={held}
            chosen={chosen}
            disabled={disabled}
            open={searching || opened.includes(group.key)}
            onOpen={(open) => {
              setOpened(
                open ? [...opened, group.key] : opened.filter((other) => other !== group.key),
              );
            }}
            onToggle={toggle}
          />
        ))}
      </div>
    </div>
  );
}

function Group({
  group,
  all,
  held,
  chosen,
  disabled,
  open,
  onOpen,
  onToggle,
}: {
  group: EventGroup;
  all: readonly EventType[];
  held: ReadonlySet<string>;
  chosen: ReadonlySet<string>;
  disabled: boolean;
  open: boolean;
  onOpen: (open: boolean) => void;
  onToggle: (entry: string, on: boolean) => void;
}) {
  const t = useT();
  const id = useId();
  const covered = chosen.has('*') || chosen.has(group.wildcard);
  const count = all.filter((event) => chosen.has(event.type) || isCovered(event, chosen)).length;
  return (
    <section aria-label={group.key}>
      <div className="bg-panel flex items-center gap-2 px-3 py-1.5 text-sm">
        <Button
          variant="ghost"
          size="sm"
          className="px-1"
          aria-expanded={open}
          aria-label={t(m.form.expand, { group: group.key })}
          onClick={() => {
            onOpen(!open);
          }}
        >
          {open ? (
            <ChevronDown aria-hidden="true" className="size-4" />
          ) : (
            <ChevronRight aria-hidden="true" className="size-4" />
          )}
        </Button>
        <label className="flex items-center gap-2">
          <Checkbox
            checked={covered}
            disabled={disabled || chosen.has('*') || (!covered && !allHeld(all, held))}
            onCheckedChange={(on) => {
              onToggle(group.wildcard, on);
            }}
          />
          {t(m.form.groupAll, { group: group.key })}
        </label>
        <span className={`num ml-auto text-xs ${count === 0 ? 'text-muted-fg' : 'font-medium'}`}>
          {t(m.form.groupCount, { selected: count, total: all.length })}
        </span>
      </div>
      {open ? (
        <ul className="py-1">
          {group.events.map((event) => {
            const implied = isCovered(event, chosen);
            const checked = implied || chosen.has(event.type);
            const mayReceive = held.has(event.required_permission);
            return (
              <li key={event.type} className="px-3 py-1 pl-11 text-sm">
                <label htmlFor={`${id}-${event.type}`} className="flex items-start gap-2">
                  <Checkbox
                    id={`${id}-${event.type}`}
                    className="mt-0.5"
                    aria-label={event.type}
                    checked={checked}
                    disabled={disabled || implied || (!checked && !mayReceive)}
                    onCheckedChange={(on) => {
                      onToggle(event.type, on);
                    }}
                  />
                  <span className="min-w-0">
                    <code className="text-xs">{event.type}</code>
                    <span className="text-muted-fg block text-xs">
                      {[
                        event.description,
                        ...(event.is_sensitive ? [t(m.form.sensitive)] : []),
                        ...(mayReceive ? [] : [t(m.form.notHeld)]),
                      ].join(' · ')}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
