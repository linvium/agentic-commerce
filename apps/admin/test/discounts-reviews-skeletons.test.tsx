import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderDashboard } from './dashboard-fixture';
import { json, PAGE } from './order-fixture';
import { PROMOTION } from './promotion-fixture';

// FE-52: the discount and review records show skeletons, not a blank area, while they load.
const BASE = '/demo/webshop/production';
const never = new Promise<Response>(() => undefined);
describe('discount and review loading states (FE-52)', () => {
  it('draws the promotion page with its cards while it is pending', async () => {
    renderDashboard(`${BASE}/promotions`, {
      permissions: ['discounts:read'],
      handle: (url) => {
        if (url.startsWith('/env/api/promotion/prm_1')) return never;
        if (url.startsWith('/env/api/promotion')) return json(200, { items: [PROMOTION], ...PAGE });
        return undefined;
      },
    });
    await userEvent.click(await screen.findByRole('link', { name: PROMOTION.name }));
    expect(await screen.findByText('Limits and budget')).toBeTruthy();
    expect(screen.getByText('Loading…')).toBeTruthy();
  });

  it('draws the review cards while the review is pending', async () => {
    renderDashboard(`${BASE}/reviews?tab=all&review=rev_1`, {
      permissions: ['reviews:read'],
      handle: (url) => (url.startsWith('/env/api/review') ? never : undefined),
    });
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText('Author')).toBeTruthy();
    expect(within(sheet).getAllByText('Loading…').length).toBeGreaterThan(0);
  });
});
