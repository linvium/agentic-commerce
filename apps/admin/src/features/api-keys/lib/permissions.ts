import type { Permission } from '@commerce/contracts';
import type { MessageDescriptor } from '../../../shared/i18n';
import { apiKeyMessages as m } from './messages';

/** One row of the matrix: a resource and the actions on it. */
export type PermissionRow = { resource: string; permissions: readonly Permission[] };
export type PermissionGroup = { key: string; rows: readonly PermissionRow[] };

/** The environment permissions by group and resource, in catalog order. */
export function permissionGroups(
  catalog: readonly Permission[],
  query: string,
): readonly PermissionGroup[] {
  const needle = query.trim().toLowerCase();
  const groups = new Map<string, Map<string, Permission[]>>();
  for (const permission of [...catalog].sort((a, b) => a.sort - b.sort)) {
    if (permission.scope !== 'environment') continue;
    const text = `${permission.code} ${permission.name} ${permission.description}`.toLowerCase();
    if (needle !== '' && !text.includes(needle)) continue;
    const rows = groups.get(permission.group_key) ?? new Map<string, Permission[]>();
    rows.set(permission.resource, [...(rows.get(permission.resource) ?? []), permission]);
    groups.set(permission.group_key, rows);
  }
  return [...groups].map(([key, rows]) => ({
    key,
    rows: [...rows].map(([resource, permissions]) => ({ resource, permissions })),
  }));
}

/** Every code with the codes it includes: a key holds exactly the codes it is given (BR-F04-05). */
export function withImplied(codes: readonly string[], catalog: readonly Permission[]): string[] {
  const byCode = new Map(catalog.map((permission) => [permission.code, permission]));
  const all = new Set(codes);
  for (const code of all) for (const next of byCode.get(code)?.implies ?? []) all.add(next);
  return [...all];
}

type Preset = {
  key: string;
  label: MessageDescriptor;
  matches: (permission: Permission) => boolean;
};

const oneOf = (codes: readonly string[]) => (permission: Permission) =>
  codes.includes(permission.code);

/** §12.2: starting points for the usual integrations. */
export const PERMISSION_PRESETS: readonly Preset[] = [
  {
    key: 'read',
    label: m.permissions.read,
    matches: (permission) => permission.action === 'read',
  },
  {
    key: 'orders',
    label: m.permissions.orders,
    matches: oneOf([
      'orders:read',
      'orders:fulfill',
      'shipping:read',
      'shipping:labels',
      'shipping:tracking_ingest',
      'warehouses:read',
    ]),
  },
  {
    key: 'catalog',
    label: m.permissions.catalog,
    matches: oneOf([
      'products:read',
      'products:write',
      'products:publish',
      'product_types:read',
      'categories:read',
      'categories:write',
      'brands:read',
      'brands:write',
      'attributes:read',
      'assets:read',
      'assets:write',
      'price_lists:read',
      'price_lists:write',
    ]),
  },
  {
    key: 'inventory',
    label: m.permissions.inventory,
    matches: oneOf([
      'products:read',
      'warehouses:read',
      'inventory:read',
      'inventory:adjust',
      'inventory:sync',
    ]),
  },
];
