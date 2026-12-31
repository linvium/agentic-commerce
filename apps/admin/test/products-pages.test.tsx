import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderDashboard } from './dashboard-fixture';
import { json, listItem, page, product } from './products-fixture';

const BASE = '/demo/webshop/production';
const READ = ['products:read'];
const ALL = [
  'products:read',
  'products:write',
  'products:publish',
  'brands:read',
  'categories:read',
  'taxes:read',
];

const BRAND = {
  id: 'brd_1',
  name: 'Northwind',
  slug: 'northwind',
  description: null,
  logo_asset_id: null,
  logo_dark_asset_id: null,
  banner_asset_id: null,
  website_url: null,
  country_of_origin: 'BA',
  is_visible: true,
  is_featured: false,
  sort_order: 0,
  manufacturer_legal_name: null,
  manufacturer_address: null,
  manufacturer_email: null,
  manufacturer_contact_url: null,
  eu_responsible_person: null,
  seo: {
    title: null,
    description: null,
    keywords: [],
    og_image_asset_id: null,
    canonical_url: null,
    noindex: false,
    structured_data_overrides: null,
  },
  product_count: 3,
  external_reference: null,
  translations: [],
  warnings: [],
  metadata: {},
  private_metadata: {},
  version: 1,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

function render(path: string, permissions: string[]) {
  const sent: { method: string; path: string; body: Record<string, unknown> }[] = [];
  const current = product();
  const view = renderDashboard(path, {
    permissions,
    handle: (url, init) => {
      const { pathname } = new URL(url, 'http://x');
      if (!pathname.startsWith('/env/api/') || pathname.startsWith('/env/api/dashboard'))
        return undefined;
      const method = init?.method ?? 'GET';
      const body =
        typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
      sent.push({ method, path: pathname, body });
      if (pathname === '/env/api/product/prd_1') {
        return json(200, method === 'PATCH' ? { ...current, ...body, warnings: [] } : current);
      }
      if (pathname === '/env/api/product') return json(200, page([listItem(1)]));
      if (pathname === '/env/api/storefront-layout-use') {
        return json(200, {
          total: 1,
          items: [
            {
              layout_id: 'lay_1',
              client_key: 'web',
              client_name: 'Web shop',
              target: { type: 'category', id: 'cat_1', key: null },
              target_name: 'Shoes',
              template_key: 'home',
              template_label: { en: 'Home' },
              ids: ['prd_1'],
              in_published: false,
              in_draft: true,
            },
          ],
        });
      }
      if (pathname === '/env/api/brand') return json(200, page([BRAND]));
      if (pathname === '/env/api/brand/brd_1') return json(200, BRAND);
      return json(404, { errors: [{ code: 'NOT_FOUND', message: 'x', message_key: 'x' }] });
    },
  });
  return { ...view, sent };
}

describe('product details page', () => {
  it('shows the product, with Edit only for products:write', async () => {
    const view = render(`${BASE}/products/prd_1`, ['products:read', 'products:write']);
    expect(await screen.findByRole('heading', { name: product().name })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Variants' })).toBeTruthy();
    expect(screen.getAllByText('Sample data').length).toBeGreaterThan(0);
    await userEvent.setup().click(screen.getByRole('link', { name: 'Edit' }));
    await waitFor(() => {
      expect(view.router.state.location.pathname).toBe(`${BASE}/products/prd_1/edit`);
    });
  });

  it('says which shop layouts use the product, there and before deleting it (AC-F27-23)', async () => {
    const view = render(`${BASE}/products/prd_1`, [
      'products:read',
      'products:write',
      'products:delete',
      'layouts:read',
    ]);
    const user = userEvent.setup();
    const card = await screen.findByRole('region', { name: /^Used in the shop/ });
    expect(within(card).getByText('Draft only')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /^More/ }));
    await user.click(await screen.findByRole('menuitem', { name: 'Move to Trash' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Category Shoes (Web shop)')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await user.click(within(card).getByRole('button', { name: 'Category Shoes (Web shop)' }));
    await waitFor(() => {
      expect(view.router.state.location.pathname).toBe(`${BASE}/layouts/lay_1`);
    });
  });

  it('has no Edit without products:write', async () => {
    render(`${BASE}/products/prd_1`, READ);
    expect(await screen.findByRole('heading', { name: product().name })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
  });
});

describe('product edit page', () => {
  it('has one switch per channel and keeps the dates behind a closed disclosure', async () => {
    const user = userEvent.setup();
    render(`${BASE}/products/prd_1/edit`, ALL);
    const card = within(await screen.findByRole('region', { name: 'Availability' }));
    const toggles = card.getAllByRole('switch', { name: /^Visible in / });
    expect(toggles.length).toBeGreaterThan(0);
    expect(card.queryByRole('textbox', { name: 'Can be bought from' })).toBeNull();
    const [first] = toggles;
    if (!first) throw new Error('no channel');
    if (first.getAttribute('aria-checked') !== 'true') await user.click(first);
    const disclosure = card.getAllByRole('button', { name: 'Schedule and options' })[0];
    if (!disclosure) throw new Error('no disclosure');
    expect(disclosure.getAttribute('aria-expanded')).toBe('false');
    await user.click(disclosure);
    expect(card.getByRole('textbox', { name: 'Can be bought from' })).toBeTruthy();
  });

  it('picks a brand by name and saves its ID', async () => {
    const user = userEvent.setup();
    const view = render(`${BASE}/products/prd_1/edit`, ALL);
    await user.click(await screen.findByRole('combobox', { name: 'Brand' }));
    await user.click(await screen.findByRole('option', { name: 'Northwind' }));
    await user.click(await screen.findByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(view.sent.find((item) => item.method === 'PATCH')?.body).toMatchObject({
        brand: 'brd_1',
      });
    });
  });
});

describe('products list', () => {
  it('opens the quick view from a row and from its name, keeping the list', async () => {
    const user = userEvent.setup();
    const view = render(`${BASE}/products`, ALL);
    await user.click(await screen.findByRole('link', { name: 'Classic Tee 1' }));
    const sheet = within(await screen.findByRole('dialog'));
    expect(await sheet.findByRole('button', { name: 'Open product' })).toBeTruthy();
    expect(sheet.getByRole('button', { name: 'Edit' })).toBeTruthy();
    expect(view.router.state.location.search).toMatchObject({ product: 'prd_1' });
    expect(view.router.state.location.pathname).toBe(`${BASE}/products`);
  });

  it('opens the details page from the button at the end of the row', async () => {
    const user = userEvent.setup();
    const view = render(`${BASE}/products`, ALL);
    await user.click(await screen.findByRole('button', { name: 'Open product, Classic Tee 1' }));
    await waitFor(() => {
      expect(view.router.state.location.pathname).toBe(`${BASE}/products/prd_1`);
    });
  });
});
