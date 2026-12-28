import type { Product, Variant } from '@commerce/contracts';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fakeApi, renderDashboard } from './dashboard-fixture';
import { json, product, variant } from './products-fixture';

const BASE = '/demo/webshop/production';
const PERMISSIONS = ['products:read', 'products:write', 'products:publish', 'products:read_cost'];

/** The product sold in two channels, each variant with its own price in each. */
function twoChannels(current: Product): Product {
  const [listing] = current.channel_listings;
  if (!listing) throw new Error('fixture without a listing');
  return {
    ...current,
    channel_listings: [listing, { ...listing, id: 'pcl_de', channel: 'chn_de' }],
    variants: current.variants.map((item: Variant) => {
      const [price] = item.channel_listings;
      if (!price) return item;
      return {
        ...item,
        channel_listings: [
          price,
          { ...price, id: `${item.id}_de`, channel: 'chn_de', price: '7.50' },
        ],
      };
    }),
  };
}

function render(current: Product) {
  return renderDashboard(`${BASE}/products/prd_1/edit`, {
    permissions: PERMISSIONS,
    handle: (url, init) => {
      if (url.startsWith('/env/api/dashboard/context')) {
        return fakeApi({ permissions: PERMISSIONS })
          .fetchFn(url, init)
          .then(async (response) => {
            const context = (await response.json()) as { channels: Record<string, unknown>[] };
            const [first] = context.channels;
            return json(200, {
              ...context,
              channels: [
                first,
                { ...first, id: 'chn_de', name: 'Germany', code: 'DE', currency: 'EUR' },
              ],
            });
          });
      }
      if (url.startsWith('/env/api/product/prd_1')) return json(200, current);
      return undefined;
    },
  });
}

const multi = () =>
  twoChannels(
    product(
      { product_type: { id: 'pty_1', name: 'Apparel', kind: 'standard', has_variants: true } },
      [variant(1), variant(2)],
    ),
  );

const price = (name: string) => screen.getByLabelText<HTMLInputElement>(`Price of ${name}`);

describe('variants section of the edit page', () => {
  it('shows the prices of the chosen channel and keeps an edit with its channel', async () => {
    const user = userEvent.setup();
    render(multi());
    await screen.findByLabelText('Price of Red / 1');
    expect(price('Red / 1').value).toBe('19.99');
    await user.clear(price('Red / 1'));
    await user.type(price('Red / 1'), '21.00');
    await user.click(screen.getByRole('tab', { name: 'Germany · EUR' }));
    expect(price('Red / 1').value).toBe('7.50');
    await user.click(screen.getByRole('tab', { name: 'Poland · PLN' }));
    expect(price('Red / 1').value).toBe('21.00');
  });

  it('shows the old value of a changed cell', async () => {
    const user = userEvent.setup();
    render(multi());
    await screen.findByLabelText('Price of Red / 1');
    expect(screen.queryByText('was 19.99')).toBeNull();
    await user.clear(price('Red / 1'));
    await user.type(price('Red / 1'), '21.00');
    expect(screen.getByText('was 19.99')).toBeTruthy();
  });

  it('is one row for a product without variants, with the rest under the table', async () => {
    render(twoChannels(product()));
    const section = within(await screen.findByRole('region', { name: 'Variants' }));
    const table = within(section.getByRole('table'));
    // The header row and the one variant.
    expect(table.getAllByRole('row')).toHaveLength(2);
    expect(table.getByRole('switch', { name: /^For sale: Poland/ })).toBeTruthy();
    expect(section.getByRole('button', { name: 'Change product type' })).toBeTruthy();
    expect(section.getByRole('checkbox')).toBeTruthy();
  });
});
