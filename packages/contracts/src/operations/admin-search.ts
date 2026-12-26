// F22 §9.2 `admin_search.query` (slice F22.11): one search over what staff look for. Handler:
// apps/api/src/search/admin-search.ts.
import { z } from 'zod';
import { registry } from './registry.js';

/** In the order the groups are shown. */
export const ADMIN_SEARCH_TYPES = [
  'order',
  'customer',
  'product',
  'variant',
  'draft_order',
  'return',
  'gift_card',
  'voucher',
  'promotion',
  'category',
  'collection',
  'brand',
  'page',
] as const;
export type AdminSearchType = (typeof ADMIN_SEARCH_TYPES)[number];

export const AdminSearchItemSchema = z.object({
  entity_type: z.enum(ADMIN_SEARCH_TYPES),
  id: z.string(),
  title: z.string(),
  subtitle: z.string().nullable(),
  status: z.string().nullable(),
  /** The total of an order, the balance of a gift card. */
  amount: z.object({ amount: z.string(), currency: z.string() }).nullable(),
  /** Its dashboard page, below the environment. */
  url_path: z.string(),
  /** `identifier`: the text is its number, code, email, phone or id; otherwise the text occurs in it. */
  matched: z.enum(['identifier', 'text']),
});
export type AdminSearchItem = z.infer<typeof AdminSearchItemSchema>;

export const adminSearchQuery = registry.define({
  name: 'admin_search.query',
  surface: 'admin',
  kind: 'get',
  title: 'Search the store',
  summary:
    'Orders, customers, products and the other things staff look for, by name, number, email, phone, SKU, barcode, code or id, a few of each kind. Only kinds the caller may read, and orders, drafts and returns only of the caller’s channels. A kind with an exact match (`matched: identifier`) comes first.',
  input: z.object({
    q: z.string().trim().min(1).max(200),
    /** Comma-separated in a GET query; every kind when left out. */
    types: z
      .preprocess(
        (value) => (typeof value === 'string' ? value.split(',') : value),
        z.array(z.enum(ADMIN_SEARCH_TYPES)).min(1).max(ADMIN_SEARCH_TYPES.length),
      )
      .optional(),
    limit_per_type: z.coerce.number().int().min(1).max(20).default(5),
  }),
  output: z.object({
    groups: z.array(
      z.object({
        entity_type: z.enum(ADMIN_SEARCH_TYPES),
        items: z.array(AdminSearchItemSchema),
        /** There are more than `limit_per_type`; the list of the kind shows them all. */
        has_more: z.boolean(),
      }),
    ),
  }),
  permissions: ['dashboard:read'],
  http: { method: 'GET', path: '/admin-search' },
  mcp: {
    exclude: true,
    notes: 'The search box of the dashboard; agents use the list tool of each kind.',
  },
});
