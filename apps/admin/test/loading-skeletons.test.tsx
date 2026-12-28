import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CreditCard } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { DetailPageSkeleton, SectionCard } from '../src/shared/detail';
import { renderDashboard } from './dashboard-fixture';
import { EVENT, json, ORDER, PAGE, SUMMARY } from './order-fixture';

const BASE = '/demo/webshop/production';
const never = new Promise<Response>(() => undefined);
/** One per loading region: the spoken text, not the drawing. */
const loadingRegions = () => screen.getAllByText('Loading…');

describe('loading skeletons (FE-52)', () => {
  it('keeps the card header and replaces its body while the section is pending', () => {
    render(
      <SectionCard
        hue="payment"
        icon={CreditCard}
        title="Payment"
        aside={<span>Paid</span>}
        loading
      >
        <p>Total</p>
      </SectionCard>,
    );
    expect(screen.getByRole('heading', { name: 'Payment' })).toBeTruthy();
    expect(screen.queryByText('Total')).toBeNull();
    expect(screen.queryByText('Paid')).toBeNull();
    expect(loadingRegions()).toHaveLength(1);
  });

  it('announces one loading status for a whole page, without the shapes, still without motion', () => {
    const { container } = render(<DetailPageSkeleton progress={5} />);
    expect(loadingRegions()).toHaveLength(1);
    const shapes = container.querySelectorAll('[data-slot="skeleton"]');
    expect(shapes.length).toBeGreaterThan(10);
    for (const shape of shapes) {
      expect(shape.getAttribute('aria-hidden')).toBe('true');
      expect(shape.className).toContain('motion-reduce:animate-none');
    }
  });
});

describe('opening an order from the list', () => {
  function renderOrders(detail: () => Promise<Response> | Response, calls: string[] = []) {
    return renderDashboard(`${BASE}/orders`, {
      permissions: ['orders:read'],
      handle: (url) => {
        calls.push(url);
        if (url.startsWith('/env/api/order/ord_1/timeline'))
          return json(200, { items: [EVENT], ...PAGE });
        if (url.startsWith('/env/api/order/ord_1')) return detail();
        if (url.startsWith('/env/api/order')) return json(200, { items: [SUMMARY], ...PAGE });
        return undefined;
      },
    });
  }
  const detailCalls = (calls: string[]) => calls.filter((url) => url === '/env/api/order/ord_1');
  const row = async () =>
    (await screen.findByRole('link', { name: '1042' })).closest('tr') as HTMLTableRowElement;

  it('shows the header from the list row and skeletons while the order loads', async () => {
    renderOrders(() => never);
    await userEvent.click(await screen.findByRole('link', { name: '1042' }));
    const heading = await screen.findByRole('heading', { name: 'Order #1042', level: 1 });
    const header = heading.closest('header') as HTMLElement;
    expect(within(header).getByText('Unfulfilled')).toBeTruthy();
    // The card titles are part of the drawing; a screen reader hears only "Loading".
    expect(screen.getAllByText('Payment').length).toBeGreaterThan(0);
    expect(loadingRegions()).toHaveLength(1);
    expect(screen.queryByText('Linen shirt')).toBeNull();
  });

  it('preloads the order when the row is hovered, and opens it from that answer', async () => {
    const calls: string[] = [];
    renderOrders(() => json(200, ORDER), calls);
    await userEvent.hover(await row());
    await waitFor(() => {
      expect(detailCalls(calls)).toHaveLength(1);
    });
    await userEvent.click(screen.getByRole('link', { name: '1042' }));
    expect(await screen.findByText('Linen shirt')).toBeTruthy();
    expect(detailCalls(calls)).toHaveLength(1);
  });
});
