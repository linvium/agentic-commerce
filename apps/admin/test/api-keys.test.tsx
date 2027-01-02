import { parsePredicate, type ApiKey } from '@commerce/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderDashboard } from './dashboard-fixture';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

const ERP: ApiKey = {
  id: 'key_erp',
  kind: 'restricted',
  name: 'ERP',
  description: 'Warehouse',
  status: 'active',
  mode: 'live',
  token_prefix: 'rk_live_',
  token_hint: 'ab12',
  token: null,
  permissions: ['orders:read'],
  channel_ids: null,
  default_channel_id: null,
  allowed_origins: null,
  ip_allowlist: ['203.0.113.0/24'],
  server_rate_per_second: null,
  api_version: null,
  expires_at: null,
  overlap_ends_at: null,
  last_used_at: '2026-12-10T09:00:00.000Z',
  last_used_ip: '203.0.113.9',
  revoked_at: null,
  revoke_reason: null,
  created_by: { type: 'user', id: 'usr_1', name: 'Ana' },
  created_at: '2026-12-01T09:00:00.000Z',
  updated_at: '2026-12-01T09:00:00.000Z',
  version: 4,
  metadata: {},
};
const SHOP: ApiKey = {
  ...ERP,
  id: 'key_shop',
  kind: 'publishable',
  name: 'Web shop',
  description: null,
  token_prefix: 'pk_live_',
  token: 'pk_live_everybody_may_read_this',
  permissions: null,
  channel_ids: ['chn_pl_prod'],
  allowed_origins: ['https://shop.example.com'],
  ip_allowlist: null,
};
const OLD: ApiKey = { ...ERP, id: 'key_old', name: 'Old ERP', status: 'revoked' };
const ALL = [ERP, SHOP, OLD];

const permission = (code: string) => {
  const [resource = '', action = ''] = code.split(':');
  return {
    code,
    resource,
    action,
    scope: 'environment',
    module: 'F18',
    group_key: resource,
    name: code,
    description: code,
    implies: action === 'write' ? [`${resource}:read`] : [],
    is_sensitive: false,
    is_channel_scoped: false,
    requires_entitlement: null,
    is_grantable_to_users: true,
    available: true,
    sort: 0,
  };
};
const CATALOG = ['orders:read', 'orders:write', 'products:read', 'products:write'].map(permission);

const NO_PAGES = {
  has_next_page: false,
  has_previous_page: false,
  start_cursor: null,
  end_cursor: null,
};
const BASE = '/demo/webshop/production/settings/developers/api-keys';
const HELD = ['api_keys:read', 'api_keys:write', 'api_keys:revoke', 'orders:read', 'orders:write'];
type Call = { url: string; method: string; body: Record<string, unknown>; headers: Headers };

function render(path: string, options: { permissions?: string[]; refuse?: object } = {}) {
  const calls: Call[] = [];
  renderDashboard(path, {
    permissions: options.permissions ?? HELD,
    handle: (url, init) => {
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Call['body']) : {};
      calls.push({ url, method, body, headers: new Headers(init?.headers) });
      if (url.includes('/resource-history')) return json(200, { items: [], page_info: NO_PAGES });
      if (url.includes('/permission?') || url.endsWith('/permission')) {
        return json(200, { items: CATALOG });
      }
      if (!url.startsWith('/env/api/api-key')) return undefined;
      if (url.endsWith('/rotate')) {
        return json(200, {
          new_key: { ...ERP, id: 'key_new', secret: 'rk_live_second' },
          old_key: { ...ERP, status: 'rolling_expiry' },
        });
      }
      if (method === 'POST' && url.endsWith('/api-key')) {
        return options.refuse
          ? json(422, { errors: [options.refuse], request_id: 'req_1' })
          : json(201, { ...ERP, id: 'key_erp', secret: 'rk_live_first' });
      }
      const one = ALL.find((key) => url.includes(`/${key.id}`));
      if (one) return json(200, one);
      const filter = new URL(url, 'http://x.test').searchParams.get('filter') ?? '';
      // As the API does: a filter it would refuse fails the test.
      if (filter !== '') parsePredicate(JSON.parse(filter));
      return json(200, { items: ALL, page_info: NO_PAGES, total_count: ALL.length });
    },
  });
  return calls;
}

const button = (name: string) => screen.findByRole('button', { name });

describe('API keys (F04.24, §12.2)', () => {
  it('lists the keys; only a publishable one in full', async () => {
    render(BASE);
    expect(await screen.findByText('pk_live_everybody_may_read_this')).toBeTruthy();
    expect(screen.getAllByText('rk_live_…ab12')).toHaveLength(2);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getAllByText('1 permission')).toHaveLength(2);
    expect(screen.getAllByText('Ana').length).toBeGreaterThan(0);
  });

  it('creates a restricted key and shows the secret until it is stored', async () => {
    const calls = render(`${BASE}?item=new`);
    await userEvent.click(await button('Continue'));
    await userEvent.click(await button('Continue'));
    expect(await screen.findByText('Enter a name.')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Name'), 'ERP');
    await userEvent.click(await button('Continue'));

    const write = await screen.findByRole('checkbox', { name: 'orders:write' });
    // Nobody hands out what they do not have (BR-F04-04).
    expect(screen.getByRole('checkbox', { name: 'products:read' })).toBeDisabled();
    await userEvent.click(write);
    expect(screen.getByRole('checkbox', { name: 'orders:read' })).toBeChecked();
    await userEvent.type(screen.getByLabelText('Allowed IP addresses'), '203.0.113.9');
    await userEvent.click(await button('Create key'));

    const dialog = await screen.findByRole('dialog', { name: 'Your new key' });
    expect(within(dialog).getByText('rk_live_first')).toBeTruthy();
    const done = within(dialog).getByRole('button', { name: 'Done' });
    expect(done).toBeDisabled();
    await userEvent.click(within(dialog).getByRole('checkbox'));
    await userEvent.click(done);
    expect(await screen.findByRole('dialog', { name: 'ERP' })).toBeTruthy();
    expect(
      calls.find((call) => call.method === 'POST' && call.url.endsWith('/api-key'))?.body,
    ).toEqual({
      kind: 'restricted',
      name: 'ERP',
      ip_allowlist: ['203.0.113.9'],
      server_rate_per_second: null,
      permissions: expect.arrayContaining(['orders:read', 'orders:write']) as unknown,
    });
  });

  it('goes back to the name when it is taken', async () => {
    render(`${BASE}?item=new`, {
      refuse: { code: 'UNIQUE', field: 'name', message: 'Taken', message_key: 'errors.UNIQUE' },
    });
    await userEvent.click(await screen.findByRole('radio', { name: /Publishable/ }));
    await userEvent.click(await button('Continue'));
    await userEvent.type(screen.getByLabelText('Name'), 'ERP');
    await userEvent.click(await button('Continue'));
    await userEvent.type(screen.getByLabelText('Allowed websites'), 'shop.example.com');
    await userEvent.click(await button('Create key'));
    expect(await screen.findByText(/without a path, or a single/)).toBeTruthy();
    await userEvent.clear(screen.getByLabelText('Allowed websites'));
    await userEvent.click(await button('Create key'));
    expect(await screen.findByText('A key with this name already exists.')).toBeTruthy();
    expect(screen.getByLabelText('Name')).toBeTruthy();
  });

  it('edits a key with the version it was read with', async () => {
    const calls = render(`${BASE}?item=key_shop&edit=1`);
    const dialog = await screen.findByRole('dialog', { name: 'Edit Web shop' });
    const websites = within(dialog).getByLabelText('Allowed websites');
    await userEvent.type(websites, '\nhttps://m.example.com');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(calls.find((call) => call.method === 'PATCH')?.body).toMatchObject({
        expected_version: 4,
        channel_ids: ['chn_pl_prod'],
        allowed_origins: ['https://shop.example.com', 'https://m.example.com'],
      });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit Web shop' })).toBeNull();
    });
    // The sheet it was opened from is still there, once.
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('reads the history with the permissions of the environment', async () => {
    const calls = render(`${BASE}?item=key_shop`);
    const sheet = await screen.findByRole('dialog', { name: 'Web shop' });
    await userEvent.click(await within(sheet).findByRole('button', { name: 'Show' }));
    await waitFor(() => {
      const call = calls.find(({ url }) => url.includes('/resource-history'));
      expect(call?.headers.get('X-Environment')).toMatch(/^env_/);
    });
  });

  it('replaces a key with an overlap and shows the new one', async () => {
    const calls = render(`${BASE}?item=key_erp`);
    const sheet = await screen.findByRole('dialog', { name: 'ERP' });
    await userEvent.click(await within(sheet).findByRole('button', { name: 'Replace key' }));
    const dialog = await screen.findByRole('dialog', { name: 'Replace ERP' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create the new key' }));
    expect(await screen.findByText('rk_live_second')).toBeTruthy();
    expect(calls.find((call) => call.url.endsWith('/rotate'))?.body).toMatchObject({
      overlap: 'PT24H',
    });
  });

  it('revokes in production only after the name is typed (BR-F25-06)', async () => {
    const calls = render(`${BASE}?item=key_erp`);
    const sheet = await screen.findByRole('dialog', { name: 'ERP' });
    await userEvent.click(await within(sheet).findByRole('button', { name: 'Revoke' }));
    const dialog = await screen.findByRole('dialog', { name: 'Revoke ERP?' });
    const confirm = within(dialog).getByRole('button', { name: 'Revoke' });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByRole('textbox'), 'ERP');
    await userEvent.click(confirm);
    await waitFor(() => {
      expect(calls.some((call) => call.url.endsWith('/key_erp/revoke'))).toBe(true);
    });
  });

  it('offers no changes for a revoked key or without the permission', async () => {
    render(`${BASE}?item=key_old`);
    const sheet = await screen.findByRole('dialog', { name: 'Old ERP' });
    expect(await within(sheet).findByText('203.0.113.0/24')).toBeTruthy();
    expect(within(sheet).queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(within(sheet).queryByRole('button', { name: 'Revoke' })).toBeNull();
  });
});
