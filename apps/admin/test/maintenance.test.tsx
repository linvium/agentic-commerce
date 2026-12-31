import type { EnvironmentMaintenance } from '@commerce/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderDashboard, TARGETS } from './dashboard-fixture';

/** `Settings › Close the shop` and the banner of a closed shop (F02.14, BR-F02-57). */

const PAGE = '/demo/webshop/production/settings/maintenance';
const MANAGE = ['org.environments:write', 'org.environments:manage_production', 'settings:read'];
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

type Sent = { url: string; organization: string | null; body: Record<string, unknown> };

/** A backend with one environment that closes and opens like the real one. */
function open(
  path: string,
  options: {
    permissions?: string[];
    maintenance?: EnvironmentMaintenance | null;
    refuse?: { status: number; error: Record<string, unknown> };
  } = {},
) {
  let maintenance = options.maintenance ?? null;
  const sent: Sent[] = [];
  const view = renderDashboard(path, {
    permissions: options.permissions ?? MANAGE,
    context: (context) => ({
      ...context,
      environment: {
        ...context.environment,
        status: maintenance ? 'maintenance' : 'active',
        maintenance,
      },
    }),
    handle: (url, init) => {
      if (!url.endsWith('/set-maintenance')) return undefined;
      const body = JSON.parse(init?.body as string) as Record<string, unknown>;
      sent.push({ url, organization: new Headers(init?.headers).get('X-Organization'), body });
      if (options.refuse) {
        return new Response(
          JSON.stringify({
            errors: [options.refuse.error],
            request_id: 'r',
            documentation_url: 'd',
          }),
          { status: options.refuse.status },
        );
      }
      maintenance = body['enabled']
        ? {
            message: (body['message'] ?? null) as string | null,
            expected_end_at: (body['expected_end_at'] ?? null) as string | null,
            started_at: maintenance?.started_at ?? new Date().toISOString(),
            auto_ends_at: inHours(72),
          }
        : null;
      return new Response(JSON.stringify({ maintenance }), { status: 200 });
    },
  });
  return { ...view, sent };
}

const CLOSED: EnvironmentMaintenance = {
  message: 'Popis robe',
  started_at: '2026-12-31T08:00:00.000Z',
  expected_end_at: null,
  auto_ends_at: '2027-01-03T08:00:00.000Z',
};
const BANNER = /The shop is closed for customers/;

describe('closing the shop', () => {
  it('asks first, then closes with the message and shows the banner on the page', async () => {
    const user = userEvent.setup();
    const { sent } = open(PAGE);
    expect(await screen.findByText('Customers can browse and buy.')).toBeInTheDocument();
    expect(screen.queryByText(BANNER)).toBeNull();
    await user.type(screen.getByLabelText('Message'), '  Selimo skladište  ');
    await user.click(screen.getByRole('button', { name: 'Close the shop' }));

    const dialog = await screen.findByRole('dialog', { name: 'Close Shop?' });
    expect(dialog).toHaveTextContent(/ERP/);
    expect(sent).toHaveLength(0);
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Close the shop' }));

    expect(await screen.findByText(BANNER)).toBeInTheDocument();
    expect(sent).toEqual([
      {
        url: '/org/api/environment/env_prod/set-maintenance',
        organization: 'demo',
        body: { enabled: true, message: 'Selimo skladište', expected_end_at: null },
      },
    ]);
    expect(await screen.findByRole('button', { name: 'Open the shop' })).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toHaveValue('Selimo skladište');
  });

  it('cancelling the question changes nothing', async () => {
    const user = userEvent.setup();
    const { sent } = open(PAGE);
    await user.click(await screen.findByRole('button', { name: 'Close the shop' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(sent).toHaveLength(0);
    expect(screen.getByText('Customers can browse and buy.')).toBeInTheDocument();
  });

  it('refuses an end that has passed or is too far before asking', async () => {
    const user = userEvent.setup();
    const { sent } = open(PAGE);
    const end = await screen.findByRole('textbox', { name: 'Expected to open' });
    await user.type(end, '2020-01-01T10:00');
    await user.click(screen.getByRole('button', { name: 'Close the shop' }));
    expect(await screen.findByText(/has not passed yet/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.clear(end);
    await user.type(end, `${inHours(24 * 40).slice(0, 10)}T10:00`);
    await user.click(screen.getByRole('button', { name: 'Close the shop' }));
    expect(await screen.findByText('Choose a time at most 30 days ahead.')).toBeInTheDocument();
    expect(sent).toHaveLength(0);
  });

  it('sends the expected end and shows it in the banner', async () => {
    const user = userEvent.setup();
    const { sent } = open(PAGE);
    const day = inHours(48).slice(0, 10);
    await user.type(
      await screen.findByRole('textbox', { name: 'Expected to open' }),
      `${day}T07:30`,
    );
    await user.click(screen.getByRole('button', { name: 'Close the shop' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Close the shop' }));
    expect(await screen.findByText(/Expected to open: .*7:30/)).toBeInTheDocument();
    expect(sent[0]?.body).toMatchObject({ message: null, expected_end_at: `${day}T07:30:00.000Z` });
  });

  it('tells why the backend refused and keeps the text', async () => {
    const user = userEvent.setup();
    open(PAGE, {
      refuse: {
        status: 409,
        error: {
          code: 'STATE_TRANSITION',
          message: 'Not possible in this state.',
          message_key: 'x',
        },
      },
    });
    await user.type(await screen.findByLabelText('Message'), 'Ostaje');
    await user.click(screen.getByRole('button', { name: 'Close the shop' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Close the shop' }));
    expect(await screen.findByText('Not possible in this state.')).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toHaveValue('Ostaje');
  });
});

describe('a closed shop', () => {
  it('says since when and until when, changes the message without asking, and opens', async () => {
    const user = userEvent.setup();
    const { sent } = open(PAGE, { maintenance: CLOSED });
    expect(await screen.findByText(/Closed since .*2026/)).toBeInTheDocument();
    expect(screen.getByText(/opens by itself at .*2027/)).toBeInTheDocument();
    const message = screen.getByLabelText('Message');
    expect(message).toHaveValue('Popis robe');
    await user.clear(message);
    await user.click(screen.getByRole('button', { name: 'Save and keep closed' }));
    await waitFor(() => {
      expect(sent[0]?.body).toEqual({ enabled: true, message: null, expected_end_at: null });
    });
    await user.click(await screen.findByRole('button', { name: 'Open the shop' }));
    expect(await screen.findByText('Customers can browse and buy.')).toBeInTheDocument();
    expect(sent[1]?.body).toEqual({ enabled: false });
    expect(screen.queryByText(BANNER)).toBeNull();
  });

  it('shows the banner with the way back on every page', async () => {
    const user = userEvent.setup();
    const { router } = open('/demo/webshop/production/settings', { maintenance: CLOSED });
    expect(await screen.findByText(BANNER)).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Change or open' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(PAGE);
    });
  });
});

describe('who may use it', () => {
  it('production is read-only without manage_production, a sandbox is not', async () => {
    const view = open(PAGE, { permissions: ['org.environments:write'] });
    expect(await screen.findByText(/not allowed to close this shop/)).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Close the shop' })).toBeNull();
    view.unmount();
    open('/demo/webshop/staging/settings/maintenance', { permissions: ['org.environments:write'] });
    expect(await screen.findByRole('button', { name: 'Close the shop' })).toBeEnabled();
  });

  it('shows the 403 page without org.environments:write', async () => {
    open(PAGE, { permissions: ['settings:read', 'settings:write'] });
    expect(
      await screen.findByRole('heading', { name: "You don't have access to Close the shop" }),
    ).toBeInTheDocument();
  });
});

describe('a closed shop in the menus', () => {
  const closed = (url: string) =>
    url.startsWith('/org/api/dashboard/switch-targets')
      ? new Response(
          JSON.stringify({
            ...TARGETS,
            environments: TARGETS.environments.map((item) =>
              item.type === 'production' ? { ...item, status: 'maintenance' } : item,
            ),
          }),
          { status: 200 },
        )
      : undefined;

  it('can still be picked in the switcher, which says that it is closed', async () => {
    const user = userEvent.setup();
    const { router } = renderDashboard('/demo/webshop/staging', { handle: closed });
    await user.click(await screen.findByRole('button', { name: 'Switch store or environment' }));
    const item = await screen.findByRole('menuitem', { name: /Production.*Closed/ });
    expect(item).not.toHaveAttribute('aria-disabled');
    await user.click(item);
    await waitFor(() => {
      expect(router.state.location.pathname).toContain('/demo/webshop/production');
    });
  });

  it('is "Closed", not "Test", in the organization menu', async () => {
    renderDashboard('/o/demo', { handle: closed });
    const nav = within(await screen.findByRole('navigation', { name: 'Organization navigation' }));
    expect(await nav.findByText('Closed')).toBeInTheDocument();
    expect(nav.queryByText('Test')).toBeNull();
  });
});
