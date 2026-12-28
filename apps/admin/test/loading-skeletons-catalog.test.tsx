import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderDashboard } from './dashboard-fixture';

const BASE = '/demo/webshop/production';
const never = new Promise<Response>(() => undefined);

/** Holds every request under `held`, so the page stays pending. */
function renderHeld(path: string, permissions: string[], held: string) {
  const calls: string[] = [];
  renderDashboard(`${BASE}${path}`, {
    permissions,
    handle: (url) => {
      if (!url.startsWith(held)) return undefined;
      calls.push(url);
      return never;
    },
  });
  return calls;
}

describe('catalog loading skeletons (FE-52)', () => {
  it.each([
    ['/product-types/pty_1', 'product_types:read', '/env/api/product-type/pty_1'],
    ['/price-lists/prl_1', 'price_lists:read', '/env/api/price-list/prl_1'],
    ['/inventory/stocktakes/stc_1', 'inventory:read', '/env/api/stocktake/stc_1'],
    ['/brands', 'brands:read', '/env/api/brand'],
  ])('shows a skeleton while %s is pending', async (path, permission, held) => {
    const calls = renderHeld(path, [permission], held);
    await waitFor(() => {
      expect(calls.length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText('Loading…').length).toBeGreaterThan(0);
  });
});
