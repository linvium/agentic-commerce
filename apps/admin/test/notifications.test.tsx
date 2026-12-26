import type { StaffNotification } from '@commerce/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderDashboard } from './dashboard-fixture';

// F25.9: the bell and the inbox drawer (F25 §12.13).

const HOME = '/demo/webshop/production';
const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });

let number = 0;
const notification = (change: Partial<StaffNotification> = {}): StaffNotification => {
  number += 1;
  return {
    id: `snt_${String(number)}`,
    alert_type: 'order.new',
    severity: 'info',
    title: `New order #${String(number)}`,
    body: '45.00 KM',
    link: { route: '/orders', entity_type: 'order', entity_id: 'ord_1' },
    occurrence_count: 1,
    last_occurred_at: new Date(Date.now() - 3_600_000 + number * 1000).toISOString(),
    read_at: null,
    archived_at: null,
    created_at: '2026-12-26T10:00:00.000Z',
    ...change,
  };
};

/** A small inbox behind the operations, as the server keeps it. */
function open(start: StaffNotification[]) {
  let items = start;
  const sent: { path: string; body: unknown }[] = [];
  const latestFirst = () =>
    items.toSorted((a, b) => b.last_occurred_at.localeCompare(a.last_occurred_at));
  const unread = () => latestFirst().filter((item) => !item.read_at && !item.archived_at);
  const states: Record<string, (item: StaffNotification) => boolean> = {
    unread: (item) => item.read_at === null && item.archived_at === null,
    all: (item) => item.archived_at === null,
    archived: (item) => item.archived_at !== null,
  };
  const now = '2026-12-26T12:00:00.000Z';
  const changes: Record<string, Partial<StaffNotification>> = {
    'mark-read': { read_at: now },
    'mark-unread': { read_at: null },
    archive: { archived_at: now, read_at: now },
    unarchive: { archived_at: null },
  };
  const view = renderDashboard(HOME, {
    permissions: ['orders:read'],
    handle: (url, init) => {
      const { pathname, searchParams } = new URL(url, 'http://admin.test');
      const [, action] = /^\/env\/api\/staff-notification(?:\/(.+))?$/.exec(pathname) ?? [];
      if (!pathname.startsWith('/env/api/staff-notification')) return undefined;
      if (action === undefined) {
        const severity = searchParams.get('severity');
        const rows = latestFirst()
          .filter(states[searchParams.get('state') ?? 'all'] ?? (() => true))
          .filter((item) => severity === null || item.severity === severity);
        return json({
          items: rows,
          page_info: {
            has_next_page: false,
            has_previous_page: false,
            start_cursor: null,
            end_cursor: null,
          },
        });
      }
      if (action === 'count-unread') {
        const rows = unread();
        const of = (severity: string) => rows.filter((item) => item.severity === severity).length;
        return json({
          count: rows.length,
          by_severity: { info: of('info'), warning: of('warning'), critical: of('critical') },
          latest: rows[0] ?? null,
        });
      }
      const change = changes[action];
      if (!change) return undefined;
      const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as {
        ids?: string[];
        all?: boolean;
        all_read?: boolean;
      };
      sent.push({ path: action, body });
      items = items.map((item) =>
        body.ids?.includes(item.id) || body.all || (body.all_read && item.read_at !== null)
          ? { ...item, ...change }
          : item,
      );
      return json({ updated: 1 });
    },
  });
  const arrive = (item: StaffNotification) => {
    items = [...items, { ...item, last_occurred_at: new Date(Date.now() + 60_000).toISOString() }];
  };
  return { ...view, sent, arrive };
}

const bell = (name: string) => screen.findByRole('button', { name });

afterEach(() => {
  vi.useRealTimers();
});

describe('notification inbox (F25.9)', () => {
  it('shows what is unread, and opens what a notification is about', async () => {
    const user = userEvent.setup();
    const dispute = notification({
      severity: 'critical',
      title: 'Payment dispute opened',
      occurrence_count: 3,
    });
    const { router, sent } = open([dispute, notification({ read_at: '2026-12-26T11:00:00.000Z' })]);
    await user.click(await bell('Notifications, 1 unread'));
    const drawer = await screen.findByRole('dialog', { name: 'Notifications' });
    const list = within(drawer).getByRole('list', { name: 'Notifications' });
    const item = await within(list).findByRole('button', { name: /^Critical ?Payment dispute/ });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(item.textContent).toContain('×3');
    await user.click(item);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`${HOME}/orders`);
    });
    expect(sent).toEqual([{ path: 'mark-read', body: { ids: [dispute.id] } }]);
    expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull();
    expect(await bell('Notifications')).toBeTruthy();
  });

  it('reads all, archives, and brings one back from the archive', async () => {
    const user = userEvent.setup();
    const { sent } = open([notification({ title: 'First' }), notification({ title: 'Second' })]);
    await user.click(await bell('Notifications, 2 unread'));
    const drawer = await screen.findByRole('dialog', { name: 'Notifications' });
    await user.click(await within(drawer).findByRole('button', { name: 'Mark all as read' }));
    expect(await within(drawer).findByText('You’re all caught up.')).toBeTruthy();
    expect(sent[0]).toMatchObject({ path: 'mark-read', body: { all: true } });

    await user.click(within(drawer).getByRole('tab', { name: 'All' }));
    await user.click(await within(drawer).findByRole('button', { name: 'Mark as unread: First' }));
    await user.click(await within(drawer).findByRole('button', { name: 'Archive: Second' }));
    await waitFor(() => {
      expect(within(drawer).queryByText('Second')).toBeNull();
    });
    await user.click(within(drawer).getByRole('tab', { name: 'Archived' }));
    await user.click(
      await within(drawer).findByRole('button', { name: 'Take out of the archive: Second' }),
    );
    expect(await within(drawer).findByText('Nothing here.')).toBeTruthy();
  });

  it('shows one importance only', async () => {
    const user = userEvent.setup();
    open([
      notification({ title: 'Order' }),
      notification({ title: 'Dispute', severity: 'critical' }),
    ]);
    await user.click(await bell('Notifications, 2 unread'));
    const drawer = await screen.findByRole('dialog', { name: 'Notifications' });
    await within(drawer).findByText('Order');
    await user.click(within(drawer).getByRole('combobox', { name: 'Importance' }));
    await user.click(await screen.findByRole('option', { name: 'Critical' }));
    await waitFor(() => {
      expect(within(drawer).queryByText('Order')).toBeNull();
    });
    expect(await within(drawer).findByText('Dispute')).toBeTruthy();
    // It would also read the ones that are filtered out.
    expect(within(drawer).queryByRole('button', { name: 'Mark all as read' })).toBeNull();
  });

  it('announces what arrives, a critical one in a toast, and stays quiet about what was there', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { arrive } = open([notification({ title: 'Old' })]);
    await bell('Notifications, 1 unread');
    expect(screen.queryByText(/^New notification/)).toBeNull();
    arrive(notification({ title: 'Fresh order' }));
    await vi.advanceTimersByTimeAsync(31_000);
    expect(await screen.findByText('New notification: Fresh order')).toBeTruthy();
    expect(await bell('Notifications, 2 unread')).toBeTruthy();
    vi.setSystemTime(Date.now() + 120_000);
    arrive(notification({ title: 'Dispute', severity: 'critical' }));
    await vi.advanceTimersByTimeAsync(31_000);
    const toast = await screen.findByText('New notification: Dispute');
    expect(
      within(toast.parentElement as HTMLElement).getByRole('button', { name: 'Open' }),
    ).toBeTruthy();
  });
});
