import type { Customer, CustomerMergeResult } from '@commerce/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderDashboard } from './dashboard-fixture';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const page = (items: unknown[], next: string | null = null) => ({
  items,
  page_info: {
    has_next_page: next !== null,
    has_previous_page: false,
    start_cursor: null,
    end_cursor: next,
  },
  total_count: items.length,
  total_count_is_estimate: false,
});
const MONEY = { amount: '0', currency: null };

const customer = (id: string, values: Partial<Customer>, orders = 0): Customer => ({
  id,
  email: `${id}@example.com`,
  is_email_confirmed: true,
  first_name: null,
  last_name: null,
  phone: null,
  is_phone_confirmed: false,
  locale: null,
  birth_date: null,
  gender: null,
  status: 'active',
  disabled_reason: null,
  is_guest_profile: false,
  source: 'admin',
  signup_channel_id: null,
  customer_type_id: null,
  default_billing_address: null,
  default_shipping_address: null,
  company_name: null,
  vat_id: null,
  vat_id_status: 'unvalidated',
  note: null,
  tags: [],
  external_reference: null,
  last_login_at: null,
  stats: {
    orders_count: orders,
    ltv: MONEY,
    aov: MONEY,
    spend_by_currency: [],
    first_order_at: null,
    last_order_at: null,
    returns_count: 0,
    refunded: MONEY,
    rfm: { recency: null, frequency: null, monetary: null, segment: null },
    refreshed_at: null,
  },
  merged_into: null,
  deleted_at: null,
  erasure_scheduled_for: null,
  metadata: {},
  private_metadata: {},
  version: 1,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  ...values,
});

const ANA = customer('cus_ana', { first_name: 'Ana', last_name: 'Kovač', phone: '+38765111' }, 1);
const ANNA = customer('cus_anna', { first_name: 'Anna', last_name: 'Kovač', phone: null }, 4);
const GUEST = customer('cus_guest', { is_guest_profile: true, last_name: 'Gost' }, 9);
const ALL = [ANA, ANNA, GUEST];
const RESULT: CustomerMergeResult = {
  target: ANNA,
  moved: { orders: 1, loyalty_points: 120, addresses: 0 },
  warnings: [{ code: 'duplicate_review', count: 1, detail: 'Whey 2 kg' }],
  dry_run: true,
};

const BASE = '/demo/webshop/production/customers';
const MAY_MERGE = ['customers:read', 'customers:write', 'customers:merge'];
type Call = { url: string; body: Record<string, unknown> };

function render(
  path: string,
  options: { permissions?: string[]; merge?: (body: Call['body']) => Response } = {},
) {
  const merges: Call['body'][] = [];
  const view = renderDashboard(path, {
    permissions: options.permissions ?? MAY_MERGE,
    handle: (url, init) => {
      if (!url.startsWith('/env/api/customer')) return undefined;
      const path = url.split('?')[0] ?? '';
      if (path === '/env/api/customer/merge') {
        const body = JSON.parse(init?.body as string) as Call['body'];
        merges.push(body);
        return options.merge?.(body) ?? json(200, { ...RESULT, dry_run: body['dry_run'] === true });
      }
      if (path === '/env/api/customer-duplicates')
        return json(
          200,
          url.includes('after=')
            ? page([{ customers: [ANA, GUEST], score: 0.6, signals: ['same_address'] }])
            : page([{ customers: [ANA, ANNA], score: 0.95, signals: ['same_phone'] }], 'next'),
        );
      if (path.endsWith('/duplicates'))
        return json(200, {
          items: [
            { customer: ANNA, score: 0.95, signals: ['same_phone', 'same_name'] },
            { customer: GUEST, score: 0.7, signals: ['same_address'] },
          ],
        });
      const one = ALL.find((row) => path === `/env/api/customer/${row.id}`);
      if (one) return json(200, one);
      if (path === '/env/api/customer') return json(200, page(ALL));
      return json(200, page([]));
    },
  });
  return { merges, view };
}
const next = async () => userEvent.click(screen.getByRole('button', { name: 'Next' }));

describe('merging customers (F14.9, §12.3)', () => {
  it('reviews a possible duplicate: who stays, which values, what moves, typed email', async () => {
    const { merges } = render(`${BASE}/cus_ana`);
    const card = await screen.findByRole('region', { name: /Possible duplicates/ });
    expect(await within(card).findByText('Same phone')).toBeTruthy();
    await userEvent.click(
      within(card).getAllByRole('button', { name: 'Review and merge' })[0] as HTMLElement,
    );

    // Both are accounts: the one with more orders stays by default.
    const dialog = await screen.findByRole('dialog', { name: 'Merge customers' });
    expect(within(dialog).getByText('Step 1 of 3')).toBeTruthy();
    expect(within(dialog).getByRole('radio', { name: /Anna Kovač/ })).toHaveProperty(
      'ariaChecked',
      'true',
    );
    await next();
    // Only the first name differs; the phone is filled by itself.
    expect(within(dialog).getAllByRole('radiogroup')).toHaveLength(1);
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Ana' }));
    await next();

    expect(await within(dialog).findByText('1 order')).toBeTruthy();
    expect(within(dialog).getByText('120 loyalty points')).toBeTruthy();
    expect(within(dialog).queryByText(/address/)).toBeNull();
    expect(
      within(dialog).getByText('Both reviewed Whey 2 kg. Only one of the reviews stays.'),
    ).toBeTruthy();
    const asked = {
      source_id: 'cus_ana',
      target_id: 'cus_anna',
      field_overrides: { first_name: 'source' },
    };
    expect(merges).toEqual([{ ...asked, dry_run: true }]);

    const confirm = within(dialog).getByRole('button', { name: 'Merge' });
    expect(confirm).toHaveProperty('disabled', true);
    await userEvent.type(
      within(dialog).getByLabelText('Type cus_anna@example.com to confirm'),
      'CUS_ANNA@example.com',
    );
    await userEvent.click(confirm);
    // The customer that stays opens.
    expect(await screen.findByRole('heading', { name: 'Anna Kovač' })).toBeTruthy();
    expect(screen.getByText('The customers are merged.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(merges).toEqual([
      { ...asked, dry_run: true },
      { ...asked, confirm_text: 'CUS_ANNA@example.com' },
    ]);
  });

  it('finds the other customer, and never lets a guest profile stay over an account', async () => {
    render(`${BASE}/cus_ana`);
    await userEvent.click(await screen.findByRole('button', { name: 'Merge with…' }));
    await userEvent.type(screen.getByRole('combobox', { name: 'The other customer' }), 'gost');
    // The customer itself is not offered.
    await userEvent.click(await screen.findByRole('option', { name: /Gost/ }));
    expect(screen.queryByRole('option', { name: /Ana Kovač/ })).toBeNull();
    const guest = await screen.findByRole('radio', { name: /Gost/ });
    expect(guest).toHaveProperty('disabled', true);
    expect(screen.getByRole('radio', { name: /Ana Kovač/ })).toHaveProperty('ariaChecked', 'true');
  });

  it('says why two customers cannot merge', async () => {
    render(`${BASE}/cus_ana`, {
      merge: () =>
        json(409, {
          errors: [
            {
              code: 'STATE_TRANSITION',
              field: 'source_id',
              message: 'Not possible.',
              message_key: 'errors.STATE_TRANSITION',
              details: { reason: 'data_request_open' },
            },
          ],
          request_id: 'req_1',
        }),
    });
    const card = await screen.findByRole('region', { name: /Possible duplicates/ });
    await userEvent.click(
      (await within(card).findAllByRole('button', { name: 'Review and merge' }))[1] as HTMLElement,
    );
    // The last names differ.
    await next();
    await next();
    expect(
      await screen.findByText(
        'One of the two has an open data request. Finish or cancel it first.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Merge' })).toHaveProperty('disabled', true);
  });

  it('lists the pairs of the shop in pages', async () => {
    render(`${BASE}/duplicates`);
    expect(await screen.findByText('95%')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('60%')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Review and merge' })[0] as HTMLElement,
    );
    expect(await screen.findByRole('dialog', { name: 'Merge customers' })).toBeTruthy();
  });

  it('offers the bulk merge only for two selected customers', async () => {
    render(BASE);
    const boxes = async () =>
      (await screen.findAllByRole('checkbox')).filter((box) => box.closest('tbody') !== null);
    await screen.findByText('Ana Kovač');
    await userEvent.click((await boxes())[0] as HTMLElement);
    expect(screen.queryByRole('button', { name: 'Merge' })).toBeNull();
    await userEvent.click((await boxes())[1] as HTMLElement);
    await userEvent.click(screen.getByRole('button', { name: 'Merge' }));
    expect(await screen.findByText('Which profile stays?')).toBeTruthy();
  });

  it('shows the duplicates but no merge without the permission', async () => {
    render(`${BASE}/cus_ana`, { permissions: ['customers:read', 'customers:write'] });
    const card = await screen.findByRole('region', { name: /Possible duplicates/ });
    expect(await within(card).findByText('Same phone')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Review and merge' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Merge with…' })).toBeNull();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Disable' })).toBeTruthy();
    });
  });
});
