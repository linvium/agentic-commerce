import { parsePredicate, type EventType, type WebhookEndpointWithStats } from '@commerce/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderDashboard } from './dashboard-fixture';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const AT = '2026-12-10T09:00:00.000Z';

const SHOP: WebhookEndpointWithStats = {
  id: 'whe_shop',
  name: 'Shop cache',
  description: null,
  kind: 'async',
  target_url: 'https://shop.example.com/api/webhooks',
  secret_hint: 'ab12',
  api_version: null,
  payload_mode: 'full',
  fields: null,
  custom_header_names: ['X-Api-Key'],
  status: 'active',
  disabled_reason: null,
  disabled_at: null,
  strict_ordering: false,
  max_concurrency: 10,
  timeout_ms: 15_000,
  consecutive_failures: 0,
  failing_since: null,
  last_success_at: AT,
  last_failure_at: null,
  subscriptions: [{ event_type: 'product.updated', filter: null }, { event_type: 'order.*' }],
  created_at: AT,
  updated_at: AT,
  version: 7,
  metadata: {},
  stats_24h: { deliveries: 200, success_rate: 0.95, p95_ms: 240 },
};
const DOWN: WebhookEndpointWithStats = {
  ...SHOP,
  id: 'whe_down',
  name: 'Old ERP',
  status: 'disabled',
  disabled_reason: 'gone_410',
  disabled_at: AT,
  stats_24h: { deliveries: 0, success_rate: null, p95_ms: null },
};
const ALL = [SHOP, DOWN];

const DELIVERY = {
  id: 'whd_1',
  webhook_endpoint_id: 'whe_shop',
  kind: 'event',
  domain_event_id: 'evt_1',
  event_type: 'order.created',
  subject_id: null,
  subject_sequence: 1,
  status: 'failed',
  attempt_count: 7,
  next_attempt_at: null,
  last_attempted_at: AT,
  succeeded_at: null,
  last_response_status: 500,
  last_error_kind: 'http_status',
  duration_ms: 120,
  payload_bytes: 20,
  replay_of_delivery_id: null,
  replay_job_id: null,
  created_at: AT,
};
const ATTEMPT = {
  attempt_number: 7,
  started_at: AT,
  duration_ms: 120,
  request_url: SHOP.target_url,
  resolved_ip: null,
  request_headers: { 'webhook-id': 'evt_1' },
  response_status: 500,
  response_headers: {},
  response_body: 'shop is down',
  error_kind: 'http_status',
  error_message: null,
  next_retry_at: null,
};

const event = (type: string, extra: Partial<EventType> = {}): EventType => ({
  type,
  module: 'F18',
  subject_type: type.split('.')[0] ?? '',
  description: `About ${type}`,
  required_permission: `${type.split('.')[0] ?? ''}s:read`,
  contains_pii: false,
  is_sensitive: false,
  is_webhook_subscribable: true,
  is_channel_scoped: false,
  ...extra,
});
const EVENTS = [
  event('order.created'),
  event('order.paid'),
  event('order.secret', { is_sensitive: true }),
  event('product.updated'),
  event('customer.created'),
];

const NO_PAGES = {
  has_next_page: false,
  has_previous_page: false,
  start_cursor: null,
  end_cursor: null,
};
const BASE = '/demo/webshop/production/settings/developers/webhooks';
const HELD = [
  'webhooks:read',
  'webhooks:write',
  'webhooks:delete',
  'webhooks:replay',
  'orders:read',
  'products:read',
];
type Call = { url: string; method: string; body: Record<string, unknown> };
type Refusal = { code: string; field?: string; details?: object };

function render(path: string, options: { permissions?: string[]; refuse?: Refusal } = {}) {
  const calls: Call[] = [];
  const list = (items: unknown[]) =>
    json(200, { items, page_info: NO_PAGES, total_count: items.length });
  const view = renderDashboard(path, {
    permissions: options.permissions ?? HELD,
    handle: (url, init) => {
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Call['body']) : {};
      calls.push({ url, method, body });
      if (url.startsWith('/env/api/event-type')) return json(200, { items: EVENTS });
      if (!url.startsWith('/env/api/webhook')) return undefined;
      if (method !== 'GET' && options.refuse) {
        return json(422, {
          errors: [{ field: null, message: 'No', message_key: 'x', ...options.refuse }],
          request_id: 'req_1',
        });
      }
      if (url.includes('webhook-delivery/whd_1') || url.includes('webhook-deliveries/whd_1')) {
        return json(
          200,
          method === 'GET'
            ? { ...DELIVERY, attempts: [ATTEMPT], payload: { type: 'order.created' } }
            : DELIVERY,
        );
      }
      if (/webhook-deliver/.test(url)) return list([DELIVERY]);
      if (/webhook-replay-job/.test(url)) {
        const job = {
          id: 'whr_1',
          webhook_endpoint_id: 'whe_shop',
          selector: { source: 'deliveries', from: AT, to: AT },
          status: 'completed',
          total: 4,
          enqueued: 4,
          succeeded: 3,
          failed: 1,
          started_at: AT,
          finished_at: AT,
          created_at: AT,
        };
        return method === 'POST' ? json(201, job) : list([job]);
      }
      if (url.endsWith('/send-test')) {
        return json(200, {
          delivery_id: 'whd_9',
          status: 'succeeded',
          response_status: 200,
          duration_ms: 31,
          response_body: '{"ok":true}',
        });
      }
      if (url.endsWith('/reveal-secret')) {
        return json(200, { secret: 'whsec_current', previous_secret: 'whsec_before' });
      }
      if (url.endsWith('/reenable')) return json(200, { ...SHOP, replay_job_id: null });
      if (method === 'POST' && url.endsWith('/webhook-endpoint')) {
        return json(201, { ...SHOP, secret: 'whsec_first' });
      }
      const one = ALL.find((endpoint) => url.includes(`/${endpoint.id}`));
      if (one) return json(200, method === 'DELETE' ? { id: one.id } : one);
      const filter = new URL(url, 'http://x.test').searchParams.get('filter') ?? '';
      // As the API does: a filter it would refuse fails the test.
      if (filter !== '') parsePredicate(JSON.parse(filter));
      return list(ALL);
    },
  });
  return { calls, ...view };
}

const button = (name: string) => screen.findByRole('button', { name });
const sent = (calls: readonly Call[], method: string) =>
  calls.find((call) => call.method === method && call.url.startsWith('/env/api/webhook'))?.body;

describe('webhooks (F04.24, §12.3)', () => {
  it('lists the endpoints with their last day', async () => {
    render(BASE);
    expect((await screen.findAllByText('shop.example.com')).length).toBe(2);
    expect(screen.getByText('95%')).toBeTruthy();
    expect(screen.getByText('240 ms')).toBeTruthy();
    expect(screen.getByText('Disabled')).toBeTruthy();
  });

  it('adds an endpoint with a group, a filter and headers, then shows the secret', async () => {
    const { calls } = render(`${BASE}/new`);
    await userEvent.type(await screen.findByLabelText('Name'), 'ERP');
    await userEvent.type(screen.getByLabelText('Address (URL)'), 'https://erp.example.com/hook');
    await userEvent.click(await button('Show the events of order'));
    await userEvent.click(screen.getByRole('checkbox', { name: 'order.created' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'All order events' }));
    // The group took the place of the single event; the sensitive one stays apart.
    expect(screen.getByRole('checkbox', { name: 'order.created' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'order.secret' })).not.toBeChecked();
    // Events the person may not read are not offered (BR-F04-70).
    expect(screen.getByRole('checkbox', { name: 'All customer events' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'All events' })).toBeDisabled();

    await userEvent.click(await button('Add filter: order.*'));
    const filter = screen.getByLabelText('Filter of order.*');
    await userEvent.click(filter);
    await userEvent.paste('{"data.status"');
    await userEvent.type(screen.getByLabelText('Own headers'), 'X-Api-Key: a:b');
    await userEvent.click(await button('Save'));
    expect(await screen.findByText(/This is not a valid filter/)).toBeTruthy();
    await userEvent.paste(':{"eq":"paid"}}');
    await userEvent.clear(filter);
    await userEvent.click(filter);
    await userEvent.paste('{"data.status":{"eq":"paid"}}');
    await userEvent.click(await button('Save'));

    expect(await screen.findByText('whsec_first')).toBeTruthy();
    expect(sent(calls, 'POST')).toMatchObject({
      name: 'ERP',
      target_url: 'https://erp.example.com/hook',
      subscriptions: [{ event_type: 'order.*', filter: { 'data.status': { eq: 'paid' } } }],
      payload_mode: 'full',
      strict_ordering: false,
      max_concurrency: 10,
      timeout_ms: 15_000,
      custom_headers: { 'X-Api-Key': 'a:b' },
    });
    await userEvent.click(await button('Done'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Shop cache' })).toBeTruthy();
  });

  it('says at the address why it was refused', async () => {
    render(`${BASE}/whe_shop?tab=settings`, {
      refuse: { code: 'INVALID', field: 'target_url', details: { reason: 'blocked_host' } },
    });
    const url = await screen.findByLabelText('Address (URL)');
    await userEvent.clear(url);
    await userEvent.type(url, 'https://10.0.0.1/hook');
    await userEvent.click(await button('Save'));
    expect(await screen.findByText(/points to a private network/)).toBeTruthy();
    expect(url).toHaveAttribute('aria-invalid', 'true');
  });

  it('keeps the saved headers unless they are replaced', async () => {
    const { calls } = render(`${BASE}/whe_shop?tab=settings`);
    expect(await screen.findByText('Saved: X-Api-Key')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Name'), ' 2');
    await userEvent.click(await button('Save'));
    await waitFor(() => {
      expect(sent(calls, 'PATCH')).toMatchObject({ name: 'Shop cache 2', expected_version: 7 });
    });
    expect(sent(calls, 'PATCH')).not.toHaveProperty('custom_headers');
  });

  it('explains a disabled endpoint and enables it with what was missed', async () => {
    const { calls } = render(`${BASE}/whe_down`);
    expect(await screen.findByText(/no longer exists \(410\)/)).toBeTruthy();
    await userEvent.click(await button('Enable and send what was missed'));
    await waitFor(() => {
      expect(calls.find((call) => call.url.endsWith('/whe_down/reenable'))?.body).toMatchObject({
        replay_since_disabled: true,
      });
    });
  });

  it('reveals the signing secret only when asked', async () => {
    render(`${BASE}/whe_shop`);
    expect(await screen.findByText('whsec_…ab12')).toBeTruthy();
    await userEvent.click(await button('Reveal'));
    expect(await screen.findByText('whsec_current')).toBeTruthy();
    expect(screen.getByText('whsec_before')).toBeTruthy();
  });

  it('opens a delivery with its attempts and sends it again', async () => {
    const { calls } = render(`${BASE}/whe_shop?tab=deliveries`);
    await userEvent.click(await button('order.created'));
    const sheet = await screen.findByRole('dialog', { name: 'order.created' });
    await userEvent.click(await within(sheet).findByRole('button', { name: 'Show details' }));
    expect(within(sheet).getByText('shop is down')).toBeTruthy();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send again' }));
    await waitFor(() => {
      expect(calls.some((call) => call.url.endsWith('/whd_1/retry'))).toBe(true);
    });
  });

  it('sends a period again and shows the progress', async () => {
    const { calls } = render(`${BASE}/whe_shop?tab=deliveries`);
    await userEvent.click(await button('Send a period again'));
    const dialog = await screen.findByRole('dialog', { name: 'Send a period again' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send again' }));
    expect(await screen.findByText('4 of 4')).toBeTruthy();
    expect(screen.getByText('1 failed')).toBeTruthy();
    expect(sent(calls, 'POST')).toMatchObject({
      endpoint_id: 'whe_shop',
      selector: { source: 'deliveries', statuses: ['failed', 'discarded'] },
    });
  });

  it('sends a test and shows the answer', async () => {
    const { calls } = render(`${BASE}/whe_shop?tab=test`);
    await userEvent.click(await button('Send test'));
    expect(await screen.findByText('Received')).toBeTruthy();
    expect(screen.getByText('31 ms')).toBeTruthy();
    expect(sent(calls, 'POST')).toMatchObject({ event_type: 'product.updated' });
  });

  it('deletes only after the name is typed', async () => {
    const { calls, router } = render(`${BASE}/whe_shop?tab=settings`);
    await userEvent.click(await button('Delete this webhook'));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Delete' });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByRole('textbox'), 'Shop cache');
    await userEvent.click(confirm);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(BASE);
    });
    expect(calls.some((call) => call.method === 'DELETE')).toBe(true);
  });

  it('only shows the settings without the permission to change them', async () => {
    render(`${BASE}/whe_shop?tab=settings`, { permissions: ['webhooks:read', 'orders:read'] });
    expect(await screen.findByLabelText('Name')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete this webhook' })).toBeNull();
  });
});
