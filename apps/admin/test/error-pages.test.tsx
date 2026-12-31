import { ApiRequestError } from '@commerce/api-client';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { isTransient } from '../src/app/query-client';
import { renderDashboard } from './dashboard-fixture';

describe('permission-gated routes (AC-F25-28)', () => {
  it('shows the 403 page and makes no taxes request without taxes:read', async () => {
    const { urls } = renderDashboard('/demo/webshop/production/settings/taxes', {
      permissions: ['orders:read'],
    });
    expect(
      await screen.findByRole('heading', { name: "You don't have access to Taxes" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/taxes:read/)).toBeInTheDocument();
    // The language bootstrap (F26.3), the user's UI preferences (F25.5) and the number at the bell
    // (F25.9) are the shell's own requests.
    expect(
      urls.filter(
        (url) =>
          !url.includes('/dashboard/') &&
          !url.includes('/ui-i18n/bootstrap') &&
          !url.includes('/user-preference') &&
          !url.includes('/staff-notification/count-unread'),
      ),
    ).toEqual([]);
    expect(urls.some((url) => url.includes('tax'))).toBe(false);
  });

  it('renders the page with taxes:read', async () => {
    renderDashboard('/demo/webshop/production/settings/taxes', {
      permissions: ['taxes:read'],
      handle: (url) =>
        url.includes('/tax-class/list') || url.includes('/tax-rate/list')
          ? new Response(JSON.stringify({ items: [] }), { status: 200 })
          : undefined,
    });
    expect(await screen.findByRole('heading', { name: 'Taxes' })).toBeInTheDocument();
  });

  it('keeps the header around a 403 inside the store', async () => {
    renderDashboard('/demo/webshop/production/settings/taxes', { permissions: [] });
    await screen.findByRole('heading', { name: /don't have access/ });
    expect(screen.getByRole('button', { name: 'Switch store or environment' })).toBeInTheDocument();
  });
});

describe('system pages', () => {
  it('shows 404 inside a store with the environment named', async () => {
    renderDashboard('/demo/webshop/staging/no-such-section');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByText(/in the staging environment/)).toBeInTheDocument();
  });

  it('shows 404 for a store the user cannot open', async () => {
    renderDashboard('/demo/other-store/production');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });

  it('shows 404 for an address of something deleted since', async () => {
    renderDashboard('/demo/webshop/production', {
      contextFailure: { status: 404, code: 'NOT_FOUND' },
    });
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });

  it('shows 500 with the request id and a retry', async () => {
    renderDashboard('/demo/webshop/production', {
      contextFailure: { status: 500, code: 'INTERNAL' },
    });
    expect(
      await screen.findByRole('heading', { name: 'Something went wrong' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Request ID: req_test')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('shows the maintenance page for an unavailable environment', async () => {
    renderDashboard('/demo/webshop/production', {
      contextFailure: {
        status: 403,
        code: 'ENVIRONMENT_UNAVAILABLE',
        details: { status: 'suspended' },
      },
    });
    expect(
      await screen.findByRole('heading', { name: 'This environment is unavailable' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/currently suspended/)).toBeInTheDocument();
  });

  it('tells staff who may not open a closed shop when it is expected to open (AC-F02-29a)', async () => {
    renderDashboard('/demo/webshop/production', {
      contextFailure: {
        status: 503,
        code: 'MAINTENANCE',
        details: { message: null, expected_end_at: '2027-01-04T08:00:00.000Z', retry_after: 300 },
      },
    });
    expect(
      await screen.findByRole('heading', { name: 'The shop is closed for maintenance' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Expected to open: .*2027/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Other stores' })).toHaveAttribute('href', '/o/demo');
  });

  it('asks a closed shop once, not three times', () => {
    const failure = (code: string) =>
      new ApiRequestError(
        503,
        {
          errors: [{ code, message: '', message_key: `errors.${code}` }],
          request_id: '',
          documentation_url: '',
        },
        null,
      );
    expect(isTransient(failure('MAINTENANCE'))).toBe(false);
    expect(isTransient(failure('INTERNAL'))).toBe(true);
  });
});
