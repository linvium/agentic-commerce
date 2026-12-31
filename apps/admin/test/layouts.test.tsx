import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { applyEdits, placeOf, withEdit, type LayoutDocument } from '../src/features/layouts';
import { renderDashboard } from './dashboard-fixture';

// F27.9 the layouts list and the form editor, against a fake API.

const BASE = '/demo/webshop/production';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const failed = (status: number, errors: Record<string, unknown>[]) =>
  json(status, {
    errors: errors.map((error) => ({ message: 'Refused.', message_key: 'errors.X', ...error })),
    request_id: 'req_1',
    documentation_url: 'https://docs.test',
  });

const ROW = {
  id: 'row1234567',
  type: 'product_row',
  layout: 'rail',
  variant: null,
  fields: { title: 'Popular', products: { source: 'manual', product_ids: [], limit: 8 } },
  slots: {},
};
const HERO = {
  id: 'hero123456',
  type: 'hero',
  layout: 'full',
  variant: null,
  fields: {},
  slots: { main: { id: 'main123456', type: 'banner', fields: { title: 'Winter' } } },
};
const DOC: LayoutDocument = { format: 1, zones: { main: [HERO, ROW] } };

const LAYOUT = {
  id: 'lay_1',
  client_key: 'web',
  target: { type: 'home', id: null, key: null },
  channel_id: null,
  template_key: 'home',
  state: 'published',
  has_unpublished_changes: false,
  published_revision: {
    id: 'lrv_1',
    number: 1,
    published_at: '2026-01-01T00:00:00.000Z',
  },
  schedule: null,
  attention_state: 'ok',
  attention_reasons: [],
  draft_definition_version: { id: 'ldv_1', number: 1 },
  version: 4,
  metadata: {},
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  draft_document: DOC,
};

const TITLE = { type: 'text', max: 40, translatable: true, label: { en: 'Title' } };
const sectionActions = (
  section: typeof ROW | typeof HERO,
  position: number,
  label: string,
  rest: Record<string, unknown>,
) => ({
  node_id: section.id,
  zone: 'main',
  position,
  type: section.type,
  label: { en: label },
  layout: section.layout,
  variant: null,
  deprecated: false,
  fields: {},
  layout_options: [],
  variants: [],
  can_move: true,
  can_remove: true,
  slots: [],
  unplaced: [],
  ...rest,
});

const allowed = (can: Record<string, boolean>) => ({
  layout_id: 'lay_1',
  version: 4,
  can: { write: true, structure: true, publish: true, delete: true, ...can },
  zones: [
    {
      key: 'main',
      mode: 'open',
      label: { en: 'Main' },
      count: 2,
      min: 0,
      max: 5,
      can_add: [{ type: 'product_row', label: { en: 'Product row' } }],
    },
  ],
  sections: [
    sectionActions(HERO, 0, 'Hero', {
      slots: [
        {
          key: 'main',
          required: true,
          block: { node_id: 'main123456', type: 'banner', deprecated: false },
          accepts: ['banner'],
        },
      ],
    }),
    sectionActions(ROW, 1, 'Product row', {
      fields: {
        title: TITLE,
        products: { type: 'product_list', required: true, max: 8, label: { en: 'Products' } },
        cta: { type: 'link', label: 'optional', name: { en: 'Button' } },
      },
    }),
  ],
  block_types: {
    banner: { label: { en: 'Banner' }, fields: { title: TITLE }, deprecated: false },
  },
  translatable_paths: [
    { node_id: 'main123456', path: 'title' },
    { node_id: ROW.id, path: 'title' },
  ],
  outdated_translations: [],
});

const TARGETS = {
  clients: [
    {
      key: 'web',
      name: 'Web shop',
      channel_ids: [],
      can_preview: true,
      templates: [
        { key: 'home', label: { en: 'Home page' }, targets: ['home'], custom_keys: [] },
        {
          key: 'global',
          label: { en: 'Every page' },
          targets: ['custom'],
          custom_keys: ['global'],
        },
      ],
    },
  ],
};
const PAGE_INFO = {
  has_next_page: false,
  has_previous_page: false,
  start_cursor: null,
  end_cursor: null,
};
const ALL = [
  'layouts:read',
  'layouts:write',
  'layouts:structure',
  'layouts:publish',
  'layouts:delete',
  'translations:write',
];

type Sent = { method: string; path: string; body: Record<string, unknown> };

function render(
  path: string,
  options: {
    permissions?: string[];
    can?: Record<string, boolean>;
    checks?: Record<string, unknown>[];
    /** Answers a write; nothing = the write is accepted. */
    onWrite?: (sent: Sent, count: number) => Response | undefined;
    layout?: Record<string, unknown>;
  } = {},
) {
  const sent: Sent[] = [];
  const view = renderDashboard(path, {
    permissions: options.permissions ?? ALL,
    handle: (url, init) => {
      const { pathname } = new URL(url, 'https://x');
      if (!pathname.startsWith('/env/api/storefront-layout')) return undefined;
      const method = init?.method ?? 'GET';
      if (pathname.endsWith('/validate')) {
        const errors = options.checks ?? [];
        return json(200, {
          valid: errors.length === 0,
          errors,
          warnings: [],
          change_class: 'none',
        });
      }
      if (method !== 'GET') {
        const body = (init?.body ? JSON.parse(init.body as string) : {}) as Sent['body'];
        const write = { method, path: pathname.replace('/env/api', ''), body };
        sent.push(write);
        const answer = options.onWrite?.(write, sent.length);
        if (answer) return answer;
        const layout = {
          ...LAYOUT,
          version: LAYOUT.version + sent.length,
          draft_document: body['draft_document'] ?? DOC,
        };
        return json(200, {
          layout,
          change_class: 'content',
          warnings: [],
          revision: { id: 'lrv_2', number: 2, published_at: '2026-01-02T00:00:00.000Z' },
        });
      }
      if (pathname.endsWith('/storefront-layout-target')) return json(200, TARGETS);
      if (pathname.endsWith('/allowed-actions')) return json(200, allowed(options.can ?? {}));
      if (pathname.endsWith('/storefront-layout/lay_1')) {
        return json(200, { ...LAYOUT, ...options.layout, translation: null });
      }
      return json(200, { items: [LAYOUT], page_info: PAGE_INFO });
    },
  });
  return { ...view, sent };
}

const section = async (name: RegExp) => {
  const list = await screen.findByRole('list', { name: 'Main' });
  return within(list).getByRole('button', { name });
};

describe('the unsaved draft', () => {
  it('keeps only real changes and writes them into the document', () => {
    const changed = withEdit({}, ROW, 'title', 'New');
    expect(changed).toEqual({ [ROW.id]: { title: 'New' } });
    expect(withEdit(changed, ROW, 'title', 'Popular')).toEqual({});
    const cleared = applyEdits(DOC, { main123456: { title: null }, [ROW.id]: { title: 'New' } });
    expect(cleared.zones['main']?.[0]?.slots['main']?.fields).toEqual({});
    expect(cleared.zones['main']?.[1]?.fields['title']).toBe('New');
  });

  it('finds the place of a problem', () => {
    expect(placeOf(DOC, 'zones.main[0].slots.main.fields.title')).toMatchObject({
      zone: 'main',
      slot: 'main',
      field: 'title',
      node: { id: 'main123456' },
    });
    expect(placeOf(DOC, 'zones.main[1].visible_until')).toMatchObject({
      field: '@visible_until',
      node: { id: ROW.id },
    });
    expect(placeOf(DOC, 'elsewhere')).toBeNull();
  });
});

describe('layouts (F27.9)', () => {
  it('lists the layouts and what still shows the version of the shop', async () => {
    const user = userEvent.setup();
    const view = render(`${BASE}/layouts`);
    expect(await screen.findByRole('link', { name: /Home page/ })).toBeTruthy();
    expect(screen.getByText('Shows the shop’s own version')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Edit Every page' }));
    await waitFor(() => {
      expect(view.sent[0]).toMatchObject({
        path: '/storefront-layout',
        body: {
          client_key: 'web',
          template_key: 'global',
          target: { type: 'custom', key: 'global' },
        },
      });
    });
  });

  it('offers no new layouts without the structure permission', async () => {
    render(`${BASE}/layouts`, { permissions: ['layouts:read', 'layouts:write'] });
    await screen.findByRole('link', { name: /Home page/ });
    expect(screen.queryByRole('button', { name: 'New layout' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Edit/ })).toBeNull();
  });
});

describe('the layout editor (F27.9)', () => {
  it('saves changed texts of a section as one draft', async () => {
    const user = userEvent.setup();
    const view = render(`${BASE}/layouts/lay_1`);
    // Two sections of a type are told apart by their title, also when it stands in a block.
    expect((await section(/^Hero/)).textContent).toContain('Winter');
    await user.click(await section(/^Product row/));
    const title = await screen.findByLabelText(/^Title/);
    await user.clear(title);
    await user.type(title, 'Best sellers');
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => {
      expect(view.sent).toHaveLength(1);
    });
    expect(view.sent[0]).toMatchObject({
      method: 'PATCH',
      path: '/storefront-layout/lay_1',
      body: { expected_version: 4 },
    });
    const document = view.sent[0]?.body['draft_document'] as LayoutDocument;
    expect(document.zones['main']?.[1]?.fields['title']).toBe('Best sellers');
    expect(document.zones['main']?.[0]).toEqual(HERO);
  });

  it('moves, adds and removes sections at once', async () => {
    const user = userEvent.setup();
    const view = render(`${BASE}/layouts/lay_1`);
    await user.click(await screen.findByRole('button', { name: 'Move Product row up' }));
    await waitFor(() => {
      expect(view.sent[0]).toMatchObject({
        path: '/storefront-layout/lay_1/move-section',
        body: { node_id: ROW.id, zone: 'main', position: 0, expected_version: 4 },
      });
    });
    await user.click(await screen.findByRole('button', { name: 'Add section to Main' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Product row' }));
    await waitFor(() => {
      expect(view.sent[1]).toMatchObject({
        path: '/storefront-layout/lay_1/add-section',
        body: { zone: 'main', type: 'product_row' },
      });
    });
    await user.click(await screen.findByRole('button', { name: 'Remove Hero' }));
    expect(view.sent).toHaveLength(2);
    await user.click(await screen.findByRole('button', { name: 'Remove' }));
    await waitFor(() => {
      expect(view.sent[2]).toMatchObject({
        path: '/storefront-layout/lay_1/remove-section',
        body: { node_id: HERO.id },
      });
    });
  });

  it('shows a refused value at its field and keeps what was typed', async () => {
    const user = userEvent.setup();
    render(`${BASE}/layouts/lay_1`, {
      onWrite: () =>
        failed(422, [
          { code: 'INVALID', field: 'zones.main[1].fields.title', message: 'Too long.' },
        ]),
    });
    await user.click(await section(/^Product row/));
    await user.type(await screen.findByLabelText(/^Title/), '!');
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => {
      expect(screen.getByLabelText(/^Title/).getAttribute('aria-invalid')).toBe('true');
    });
    expect(screen.getByLabelText<HTMLInputElement>(/^Title/).value).toBe('Popular!');
    expect((await section(/^Product row/)).textContent).toContain('1 problem');
  });

  it('keeps unsaved texts when somebody else changed the draft', async () => {
    const user = userEvent.setup();
    const view = render(`${BASE}/layouts/lay_1`, {
      onWrite: (_, count) =>
        count === 1 ? failed(409, [{ code: 'CONFLICT', field: 'expected_version' }]) : undefined,
    });
    await user.click(await section(/^Product row/));
    await user.type(await screen.findByLabelText(/^Title/), '!');
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    expect(await screen.findByText(/Somebody else changed this layout/)).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(/^Title/).value).toBe('Popular!');
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => {
      expect(view.sent).toHaveLength(2);
    });
    await waitFor(() => {
      expect(screen.queryByText(/Somebody else changed this layout/)).toBeNull();
    });
  });

  it('says what is missing before publishing and opens its section', async () => {
    const user = userEvent.setup();
    const view = render(`${BASE}/layouts/lay_1`, {
      checks: [
        {
          code: 'REQUIRED',
          field: 'zones.main[1].fields.products',
          message_key: 'errors.REQUIRED',
        },
      ],
    });
    await user.click(await screen.findByRole('button', { name: /^Product row, Products: / }));
    expect(await screen.findByLabelText(/^Title/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() => {
      expect(view.sent[0]).toMatchObject({
        path: '/storefront-layout/lay_1/publish',
        body: { expected_version: 4 },
      });
    });
  });

  it('sets when a section shows', async () => {
    const user = userEvent.setup();
    const view = render(`${BASE}/layouts/lay_1`);
    await user.click(await section(/^Product row/));
    const until = await screen.findByRole('textbox', { name: 'Until' });
    await user.type(screen.getByRole('textbox', { name: 'From' }), '2099-01-10T08:00');
    await user.type(until, '2099-01-09T08:00');
    expect(await screen.findByText('The end must be after the start.')).toBeTruthy();
    await user.clear(until);
    await user.type(until, '2099-01-17T08:00');
    expect((await section(/^Product row/)).textContent).toMatch(/From .*2099.* 8:00/);
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => {
      expect(view.sent).toHaveLength(1);
    });
    const document = view.sent[0]?.body['draft_document'] as LayoutDocument;
    const saved = document.zones['main']?.[1];
    expect(Date.parse(saved?.visible_until ?? '') - Date.parse(saved?.visible_from ?? '')).toBe(
      7 * 86_400_000,
    );
    expect(saved?.fields).toEqual(ROW.fields);
  });

  it('publishes the draft at a set time and brings the current version back', async () => {
    const user = userEvent.setup();
    const view = render(`${BASE}/layouts/lay_1`, {
      layout: { has_unpublished_changes: true },
      onWrite: ({ body }) =>
        json(200, {
          ...LAYOUT,
          schedule: { publish_at: body['publish_at'], return_at: body['return_at'] },
        }),
    });
    await section(/^Hero/);
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Publish at a set time' }));
    const goesLive = await screen.findByRole('textbox', { name: 'Goes live' });
    const back = screen.getByRole('textbox', { name: /^Back to the current version/ });
    const submit = screen.getByRole('button', { name: 'Schedule' });
    await user.type(goesLive, '2020-01-10T08:00');
    await user.click(submit);
    expect(await screen.findByText('Choose a time that is still to come.')).toBeTruthy();
    await user.clear(goesLive);
    await user.type(goesLive, '2099-01-10T08:00');
    await user.type(back, '2099-01-09T08:00');
    expect(await screen.findByText('The return must be after it goes live.')).toBeTruthy();
    await user.clear(back);
    await user.type(back, '2099-01-17T08:00');
    await user.click(submit);
    await waitFor(() => {
      expect(view.sent).toHaveLength(1);
    });
    const sent = view.sent[0];
    expect(sent?.path).toBe('/storefront-layout/lay_1/schedule');
    expect(sent?.body['expected_version']).toBe(4);
    expect(
      Date.parse(sent?.body['return_at'] as string) -
        Date.parse(sent?.body['publish_at'] as string),
    ).toBe(7 * 86_400_000);
  });

  it('says what is scheduled and cancels it', async () => {
    const user = userEvent.setup();
    const view = render(`${BASE}/layouts/lay_1`, {
      layout: { schedule: { publish_at: '2099-01-10T08:00:00.000Z', return_at: null } },
      onWrite: () => json(200, LAYOUT),
    });
    expect(await screen.findByText(/A new version goes live .*2099/)).toBeTruthy();
    await user.click(await screen.findByRole('button', { name: 'Cancel the schedule' }));
    await waitFor(() => {
      expect(view.sent[0]?.path).toBe('/storefront-layout/lay_1/cancel-schedule');
    });
  });

  it('writes a link in the form the shop reads', async () => {
    const user = userEvent.setup();
    const view = render(`${BASE}/layouts/lay_1`);
    await user.click(await section(/^Product row/));
    const button = await screen.findByRole('group', { name: 'Button' });
    await user.click(within(button).getByRole('combobox'));
    await user.click(await screen.findByRole('option', { name: 'An address in the shop' }));
    await user.type(within(button).getByLabelText('Address'), '/akcije');
    await user.type(within(button).getByLabelText(/^Text on the link/), 'See all');
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => {
      expect(view.sent).toHaveLength(1);
    });
    const document = view.sent[0]?.body['draft_document'] as LayoutDocument;
    expect(document.zones['main']?.[1]?.fields['cta']).toMatchObject({
      href: '/akcije',
      label: 'See all',
    });
  });

  it('lets an editor without structure rights change texts only', async () => {
    const user = userEvent.setup();
    render(`${BASE}/layouts/lay_1`, {
      permissions: ['layouts:read', 'layouts:write'],
      can: { structure: false, publish: false, delete: false },
    });
    await user.click(await section(/^Product row/));
    expect((await screen.findByLabelText<HTMLInputElement>(/^Title/)).disabled).toBe(false);
    for (const name of [/^Move /, /^Remove /, /^Add section/, /^Publish$/]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });
});
