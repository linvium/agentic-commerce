import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ORG_PERMISSIONS, TARGETS, renderDashboard } from './dashboard-fixture';
import { violations } from './lib/axe';
import { failure, json, recorder } from './org-fixture';

const NEW_STORE = '/o/demo/stores/new';
const readOnly = ORG_PERMISSIONS.filter((code) => !code.startsWith('org.stores'));

function store(production: string, sandbox: string) {
  const environment = (type: string, name: string, status: string) => ({
    id: `env_${type}`,
    name,
    slug: `olymp-${type}`,
    type,
    status,
    region_code: 'eu-central',
  });
  return {
    id: 'str_new',
    organization_id: 'org_1',
    name: 'Olymp',
    slug: 'olymp',
    description: null,
    color: null,
    default_region_code: 'eu-central',
    production_environment_id: 'env_production',
    status: 'active',
    sort: 0,
    environments: [
      environment('production', 'Production', production),
      environment('sandbox', 'Sandbox', sandbox),
    ],
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    version: 1,
  };
}

/** `store.get` answers the states in order and stays on the last one. */
function open(
  path: string,
  {
    states = [store('active', 'active')],
    refusal,
  }: { states?: ReturnType<typeof store>[]; refusal?: Response } = {},
) {
  const recorded = recorder();
  let asked = 0;
  const view = renderDashboard(path, {
    handle: (url, init) => {
      if (url === '/org/api/store' && init?.method === 'POST') {
        recorded.record(url, init);
        return refusal ?? json(201, { store: states[0], operation_ids: ['eop_1', 'eop_2'] });
      }
      if (url === '/org/api/store/str_new') {
        return json(200, states[Math.min(asked++, states.length - 1)]);
      }
      return undefined;
    },
  });
  return { ...view, requests: recorded.requests };
}

describe('create store (F02 12.4)', () => {
  it('creates the store, waits for its environments and opens the dashboard', async () => {
    const user = userEvent.setup();
    const { router, requests, urls, container } = open(NEW_STORE, {
      states: [store('provisioning', 'provisioning'), store('active', 'active')],
    });
    await user.type(await screen.findByLabelText('Store name'), 'Olymp');
    expect(screen.getByRole('checkbox', { name: 'Production' })).toBeDisabled();
    expect(await violations(container)).toEqual([]);
    const targetsBefore = urls.filter((url) => url.includes('switch-targets')).length;
    await user.click(screen.getByRole('button', { name: 'Create store' }));

    expect(await screen.findAllByText('Preparing')).toHaveLength(2);
    expect(requests).toEqual([
      { url: '/org/api/store', method: 'POST', body: { name: 'Olymp', with_sandbox: true } },
    ]);
    expect(router.state.location.search).toEqual({ store: 'str_new' });
    expect(screen.queryByRole('link', { name: 'Open store dashboard' })).toBeNull();

    expect(
      await screen.findByRole('link', { name: 'Open store dashboard' }, { timeout: 4_000 }),
    ).toHaveAttribute('href', '/demo/olymp/olymp-production');
    expect(screen.getAllByText('Ready')).toHaveLength(2);
    // Only ready environments are switch targets: without a fresh list the dashboard is a 404.
    expect(urls.filter((url) => url.includes('switch-targets')).length).toBeGreaterThan(
      targetsBefore,
    );
  });

  it('sends the address, the description and no sandbox when asked', async () => {
    const user = userEvent.setup();
    const { requests } = open(NEW_STORE);
    await user.type(await screen.findByLabelText('Store name'), 'Olymp');
    await user.type(screen.getByLabelText('Address (optional)'), 'olymp-ba');
    await user.type(screen.getByLabelText('Description (optional)'), 'Sport');
    await user.click(screen.getByRole('checkbox', { name: 'Also create a sandbox' }));
    await user.click(screen.getByRole('button', { name: 'Create store' }));
    await waitFor(() => {
      expect(requests[0]?.body).toEqual({
        name: 'Olymp',
        slug: 'olymp-ba',
        description: 'Sport',
        with_sandbox: false,
      });
    });
  });

  it('asks for a name before anything is sent', async () => {
    const user = userEvent.setup();
    const { requests } = open(NEW_STORE);
    await user.click(await screen.findByRole('button', { name: 'Create store' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a name');
    expect(requests).toEqual([]);
  });

  it.each([
    [failure(409, 'UNIQUE', undefined, 'slug'), 'This address is taken or not allowed'],
    [failure(402, 'PLAN_LIMIT_EXCEEDED', { limit: 'stores.max' }), 'plan'],
  ])('says why a store was refused (%#)', async (refusal, text) => {
    const user = userEvent.setup();
    open(NEW_STORE, { refusal });
    await user.type(await screen.findByLabelText('Store name'), 'Olymp');
    await user.click(screen.getByRole('button', { name: 'Create store' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it('keeps the progress after a refresh and reports a failed environment', async () => {
    open(`${NEW_STORE}?store=str_new`, { states: [store('active', 'failed')] });
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be prepared');
    expect(screen.getByText('Failed')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open store dashboard' })).toBeInTheDocument();
  });

  it('is offered on an empty overview, only to members who may create a store', async () => {
    const handle = (url: string) =>
      url.startsWith('/org/api/dashboard/switch-targets')
        ? json(200, { ...TARGETS, stores: [], environments: [] })
        : undefined;
    const allowed = renderDashboard('/o/demo', { handle });
    const main = await screen.findByRole('main');
    await screen.findByText('No stores yet.');
    expect(main.querySelector('a[href="/o/demo/stores/new"]')).not.toBeNull();
    allowed.unmount();
    renderDashboard('/o/demo', { orgPermissions: readOnly, handle });
    await screen.findByText('No stores yet.');
    expect(screen.getByRole('main').querySelector('a[href="/o/demo/stores/new"]')).toBeNull();
  });

  it('is closed to members without the permission', async () => {
    renderDashboard(NEW_STORE, { orgPermissions: readOnly });
    await waitFor(() => {
      expect(screen.queryByLabelText('Store name')).toBeNull();
      expect(screen.getByRole('main')).toHaveTextContent('org.stores:write');
    });
  });
});
