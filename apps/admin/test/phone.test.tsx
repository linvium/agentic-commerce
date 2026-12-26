import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderDashboard } from './dashboard-fixture';
import { EVENT, json, ORDER, PAGE, SUMMARY } from './order-fixture';

/** F25 §12.20: the dashboard on a phone, 375 px wide and worked with fingers. */
const BASE = '/demo/webshop/production';
const WIDTH = 375;

beforeEach(() => {
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
    const max = /max-width: (\d+)px/.exec(query)?.[1];
    return {
      matches: max === undefined ? query.includes('coarse') : WIDTH <= Number(max),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    } as unknown as MediaQueryList;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'mediaDevices');
});

function renderPhone(path: string, calls: { url: string; body?: string }[] = []) {
  const order = { ...ORDER, available_actions: ['fulfill'] };
  return renderDashboard(path, {
    permissions: ['orders:read', 'orders:write', 'orders:fulfill'],
    handle: (url, init) => {
      calls.push({ url, ...(typeof init?.body === 'string' ? { body: init.body } : {}) });
      if (url.startsWith('/env/api/order/ord_1/timeline'))
        return json(200, { items: [EVENT], ...PAGE });
      if (url.startsWith('/env/api/order/ord_1/fulfill'))
        return json(200, { fulfillments: [], order });
      if (url.startsWith('/env/api/order/ord_1')) return json(200, order);
      if (url.startsWith('/env/api/order')) return json(200, { items: [SUMMARY], ...PAGE });
      return undefined;
    },
  });
}

describe('the dashboard on a phone (F25.17)', () => {
  it('AC-F25-25: shows orders as cards and fulfils one with its tracking number', async () => {
    const user = userEvent.setup();
    const calls: { url: string; body?: string }[] = [];
    const { router } = renderPhone(`${BASE}/orders`, calls);
    const card = (await screen.findByText('Ana Kovač')).closest('li') as HTMLElement;
    expect(screen.queryByRole('table')).toBeNull();
    expect(within(card).getByText('Unfulfilled')).toBeInTheDocument();
    expect(within(card).queryByRole('checkbox')).toBeNull();

    await user.click(within(card).getAllByRole('link')[0] as HTMLElement);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`${BASE}/orders/${SUMMARY.id}`);
    });
    await user.click(await screen.findByRole('button', { name: 'Fulfill items' }));
    await user.type(screen.getByLabelText('Tracking number'), 'RR123456789BA');
    await user.click(screen.getByRole('button', { name: 'Fulfill' }));
    const call = calls.find((entry) => entry.url === '/env/api/order/ord_1/fulfill');
    expect(JSON.parse(call?.body ?? '{}')).toMatchObject({ tracking_number: 'RR123456789BA' });
  });

  it('keeps the navigation in a drawer that closes after a choice', async () => {
    const user = userEvent.setup();
    const { router } = renderPhone(`${BASE}/orders`);
    await screen.findByText('Ana Kovač');
    expect(screen.queryByRole('navigation', { name: 'Main navigation' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const nav = await screen.findByRole('navigation', { name: 'Main navigation' });
    await user.click(within(nav).getByRole('link', { name: 'Home' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(BASE);
      expect(screen.queryByRole('navigation', { name: 'Main navigation' })).toBeNull();
    });
  });

  it('offers the camera for a tracking number and says when it may not be used', async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: () => Promise.reject(new DOMException('no', 'NotAllowedError')),
      },
    });
    renderPhone(`${BASE}/orders/ord_1`);
    await user.click(await screen.findByRole('button', { name: 'Fulfill items' }));
    await user.click(screen.getByRole('button', { name: 'Scan with the camera' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/camera/i);
    // Typing stays possible.
    await user.click(screen.getAllByRole('button', { name: 'Close' }).at(-1) as HTMLElement);
    expect(screen.getByLabelText('Tracking number')).toBeEnabled();
  });
});
