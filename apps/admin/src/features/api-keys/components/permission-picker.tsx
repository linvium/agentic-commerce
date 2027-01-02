import type { Permission } from '@commerce/contracts';
import { useState } from 'react';
import { useT } from '../../../shared/i18n';
import { Button, Checkbox, Input } from '../../../shared/ui';
import { apiKeyMessages as m } from '../lib/messages';
import { permissionGroups, PERMISSION_PRESETS, withImplied } from '../lib/permissions';

type PermissionPickerProps = {
  catalog: readonly Permission[];
  /** What the person creating the key has; nobody hands out more (BR-F04-04). */
  held: ReadonlySet<string>;
  value: readonly string[];
  onChange: (codes: string[]) => void;
};

/** §12.2 the permission matrix: a row per resource, a checkbox per action. */
export function PermissionPicker({ catalog, held, value, onChange }: PermissionPickerProps) {
  const t = useT();
  const [query, setQuery] = useState('');
  const groups = permissionGroups(catalog, query);
  const selected = new Set(value);

  const toggle = (code: string, on: boolean) => {
    if (on) {
      onChange([...new Set([...value, ...withImplied([code], catalog)])]);
      return;
    }
    // Without `read`, a `write` that includes it has to go too.
    onChange(value.filter((other) => !withImplied([other], catalog).includes(code)));
  };
  const choose = (matches: (permission: Permission) => boolean) => {
    const codes = catalog
      .filter((entry) => entry.scope === 'environment' && matches(entry))
      .map((entry) => entry.code);
    onChange(withImplied(codes, catalog).filter((code) => held.has(code)));
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-fg text-xs">{t(m.permissions.presets)}</span>
        {PERMISSION_PRESETS.map((preset) => (
          <Button
            key={preset.key}
            size="sm"
            onClick={() => {
              choose(preset.matches);
            }}
          >
            {t(preset.label)}
          </Button>
        ))}
        {value.length > 0 ? (
          <span className="ml-auto flex items-center gap-2 text-xs">
            <span role="status">{t(m.permissions.selected, { count: value.length })}</span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                onChange([]);
              }}
            >
              {t(m.permissions.clear)}
            </Button>
          </span>
        ) : null}
      </div>
      <Input
        type="search"
        aria-label={t(m.permissions.search)}
        placeholder={t(m.permissions.search)}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
        }}
      />
      <div className="border-border max-h-80 overflow-auto rounded-md border">
        {groups.length === 0 ? (
          <p className="text-muted-fg p-3 text-sm">{t(m.permissions.none)}</p>
        ) : null}
        {groups.map((group) => (
          <section key={group.key} aria-label={group.key}>
            <h3 className="bg-panel text-muted-fg sticky top-0 px-3 py-1.5 text-xs font-medium uppercase">
              {group.key}
            </h3>
            <ul className="divide-border divide-y">
              {group.rows.map((row) => (
                <li
                  key={row.resource}
                  className="grid gap-x-3 gap-y-1 px-3 py-2 text-sm sm:grid-cols-[11rem_1fr]"
                >
                  <code className="text-xs leading-5">{row.resource}</code>
                  <span className="flex flex-wrap gap-x-4 gap-y-1">
                    {row.permissions.map((permission) => (
                      <label
                        key={permission.code}
                        className="flex items-center gap-1.5"
                        title={
                          held.has(permission.code)
                            ? permission.description
                            : t(m.permissions.notHeld)
                        }
                      >
                        <Checkbox
                          aria-label={permission.code}
                          checked={selected.has(permission.code)}
                          disabled={!held.has(permission.code) && !selected.has(permission.code)}
                          onCheckedChange={(checked) => {
                            toggle(permission.code, checked);
                          }}
                        />
                        <span className={held.has(permission.code) ? undefined : 'text-muted-fg'}>
                          {permission.action}
                        </span>
                        {permission.is_sensitive ? (
                          <span className="text-warn-fg text-xs">{t(m.permissions.sensitive)}</span>
                        ) : null}
                      </label>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
