import { callOperation, type ApiClientOptions } from '@commerce/api-client';
import { apiKeyList, apiKeyRevoke, type ApiKey } from '@commerce/contracts';
import type { ListDefinition, ListRow } from '../../../shared/list';
import {
  AccessCell,
  ChannelsCell,
  CreatorCell,
  ExpiresCell,
  LastUsedCell,
  StatusCell,
  TokenCell,
} from '../components/key-cells';
import { apiKeyMessages as m } from './messages';

export type KeyRow = ApiKey & ListRow;

const asKey = (row: unknown) => row as ApiKey;
const path = (base: string, item: string) => `${base}/settings/developers/api-keys?item=${item}`;
const CREATE = {
  label: m.create,
  href: (base: string) => path(base, 'new'),
  permission: 'api_keys:write',
};

type RowHandlers = {
  onRotate: (key: ApiKey) => void;
  onRevoke: (key: ApiKey) => void;
  onEdit: (key: ApiKey) => void;
  onCopyId: (key: ApiKey) => void;
};

const revokeAll = (api: ApiClientOptions, ids: readonly string[]) =>
  Promise.all(ids.map((id) => callOperation(api, apiKeyRevoke, { id })));

/** Settings › API keys (F04 §12.2) over `api_key.list`; a row opens its sheet. */
export const apiKeysList = (handlers: RowHandlers): ListDefinition<KeyRow> => ({
  resourceKey: 'api_keys',
  operation: apiKeyList,
  title: m.title,
  resourceName: m.resource,
  countLabel: m.count,
  rowLabel: (row) => row.name,
  rowHref: (row, base) => path(base, row.id),
  defaultSort: [{ field: 'created_at', direction: 'desc' }],
  columns: [
    {
      key: 'name',
      label: m.columns.name,
      type: 'link',
      sortable: true,
      default: true,
      minWidth: 200,
    },
    {
      key: 'kind',
      label: m.columns.kind,
      type: 'status',
      default: true,
      statuses: {
        secret: { label: m.kinds.secret, tone: 'warn' },
        publishable: { label: m.kinds.publishable, tone: 'info' },
        restricted: { label: m.kinds.restricted, tone: 'neutral' },
      },
    },
    {
      key: 'token_hint',
      label: m.columns.token,
      type: 'custom',
      default: true,
      minWidth: 200,
      render: (row) => <TokenCell apiKey={asKey(row)} />,
    },
    {
      key: 'permissions',
      label: m.columns.access,
      type: 'custom',
      default: true,
      render: (row) => <AccessCell apiKey={asKey(row)} />,
    },
    {
      key: 'channel_ids',
      label: m.columns.channels,
      type: 'custom',
      render: (row) => <ChannelsCell apiKey={asKey(row)} />,
    },
    {
      key: 'status',
      label: m.columns.status,
      type: 'custom',
      default: true,
      minWidth: 160,
      render: (row) => <StatusCell apiKey={asKey(row)} />,
    },
    {
      key: 'last_used_at',
      label: m.columns.lastUsed,
      type: 'custom',
      sortable: true,
      default: true,
      render: (row) => <LastUsedCell apiKey={asKey(row)} />,
    },
    {
      key: 'expires_at',
      label: m.columns.expires,
      type: 'custom',
      sortable: true,
      default: true,
      render: (row) => <ExpiresCell apiKey={asKey(row)} />,
    },
    {
      key: 'created_by',
      label: m.columns.createdBy,
      type: 'custom',
      default: true,
      render: (row) => <CreatorCell apiKey={asKey(row)} />,
    },
    { key: 'created_at', label: m.columns.created, type: 'datetime', sortable: true },
  ],
  filterFields: [
    {
      key: 'kind',
      label: m.columns.kind,
      editor: 'multi_select',
      options: (['secret', 'publishable', 'restricted'] as const).map((value) => ({
        value,
        label: m.kinds[value],
      })),
    },
    {
      key: 'status',
      label: m.columns.status,
      editor: 'multi_select',
      options: (['active', 'rolling_expiry', 'expired', 'revoked'] as const).map((value) => ({
        value,
        label: m.statuses[value],
      })),
    },
    {
      key: 'mode',
      label: m.columns.mode,
      editor: 'multi_select',
      options: (['live', 'test'] as const).map((value) => ({ value, label: m.modes[value] })),
    },
    { key: 'created_at', label: m.columns.created, editor: 'date_range' },
  ],
  bulkActions: [
    {
      key: 'revoke',
      label: m.actions.revoke,
      permission: 'api_keys:revoke',
      destructive: true,
      idsOnly: true,
      run: async (request, { api }) => {
        if (request.kind === 'ids') await revokeAll(api, request.ids);
        return { status: 'done' };
      },
    },
  ],
  rowActions: [
    { key: 'edit', label: m.actions.edit, permission: 'api_keys:write', run: handlers.onEdit },
    {
      key: 'rotate',
      label: m.actions.rotate,
      permission: 'api_keys:write',
      run: handlers.onRotate,
    },
    {
      key: 'revoke',
      label: m.actions.revoke,
      permission: 'api_keys:revoke',
      run: handlers.onRevoke,
    },
    {
      key: 'copy_id',
      label: m.actions.copyId,
      permission: 'api_keys:read',
      run: handlers.onCopyId,
    },
  ],
  primaryAction: CREATE,
  emptyState: { title: m.emptyTitle, body: m.emptyBody, cta: CREATE },
});
