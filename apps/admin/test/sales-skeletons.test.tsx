// FE-52 for the sales area: a record that is still pending shows its skeleton, never a blank page.
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderDashboard } from './dashboard-fixture';
import { json, PAGE } from './order-fixture';

const BASE = '/demo/webshop/production';
const never = new Promise<Response>(() => undefined);

describe('sales skeletons (FE-52)', () => {
  it.each([
    ['draft order', 'draft-orders', 'draft-order', 'dor_1', 'draft_orders:read', 'Summary'],
    ['return', 'returns', 'return', 'ret_1', 'returns:read', 'Return shipping'],
    ['gift card', 'gift-cards', 'gift-card', 'gc_1', 'gift_cards:read', 'Ledger'],
  ])(
    'draws the %s page with its way back and its card titles',
    async (_, path, resource, id, permission, section) => {
      const view = renderDashboard(`${BASE}/${path}`, {
        permissions: [permission],
        // The list answers empty; the record itself stays pending.
        handle: (url) => {
          if (url.startsWith(`/env/api/${resource}/${id}`)) return never;
          if (url.startsWith(`/env/api/${resource}`)) return json(200, { items: [], ...PAGE });
          return undefined;
        },
      });
      await screen.findByRole('heading', { level: 1 });
      // Not awaited: the navigation ends only when the record answers.
      void view.router.navigate({ to: `${BASE}/${path}/${id}` as never });
      expect((await screen.findAllByText(section)).length).toBeGreaterThan(0);
      expect(document.querySelector(`a[href="${BASE}/${path}"]`)).toBeTruthy();
      expect(screen.getByText('Loading…')).toBeTruthy();
    },
  );
});
