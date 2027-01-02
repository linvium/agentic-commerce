// F14 §8.8, §8.18 (slice F14.9): likely duplicates and merging two customers. Handlers:
// apps/api/src/customers/merge.
import { z } from 'zod';
import { eventRegistry } from '../events.js';
import { listInput, listOutput } from '../list.js';
import { CustomerSchema } from './customer.js';
import { registry } from './registry.js';

/** `cus_…`, `email:<address>` or `ext:<external_reference>`. */
const Reference = z.string().min(1).max(300);

/** §8.8: what makes two customers look like one person. */
export const DUPLICATE_SIGNAL_VALUES = [
  'similar_email',
  'identity_email',
  'same_phone',
  'same_address',
  'same_name',
] as const;
export type DuplicateSignal = (typeof DUPLICATE_SIGNAL_VALUES)[number];

/** Profile fields `field_overrides` can take from the source. */
export const CUSTOMER_MERGE_FIELD_VALUES = [
  'first_name',
  'last_name',
  'phone',
  'locale',
  'birth_date',
  'gender',
  'company_name',
  'vat_id',
  'note',
  'external_reference',
] as const;
export type CustomerMergeField = (typeof CUSTOMER_MERGE_FIELD_VALUES)[number];

/** What `moved` counts; `loyalty_points` is a balance, the rest are records. */
export const CUSTOMER_MERGE_MOVED_VALUES = [
  'orders',
  'checkouts',
  'payments',
  'downloads',
  'gift_cards',
  'vouchers',
  'store_credit_entries',
  'loyalty_points',
  'referrals',
  'messages',
  'consents',
  'stock_notifications',
  'searches',
  'tax_exemptions',
  'price_lists',
  'reviews',
  'wishlist_items',
  'addresses',
  'notes',
  'groups',
  'sign_in_methods',
  'data_requests',
] as const;
export type CustomerMergeMoved = (typeof CUSTOMER_MERGE_MOVED_VALUES)[number];

/** What a merge does not carry over, or changes in a way staff should know. */
export const CUSTOMER_MERGE_WARNING_VALUES = [
  /** Both reviewed the product: one review stays. `detail` is the product's name. */
  'duplicate_review',
  /** Both have an identity of the provider: the target's stays. `detail` is the provider. */
  'identity_conflict',
  /** The source could sign in with a password of its own, which stops working. */
  'password_dropped',
  'wishlist_items_dropped',
  /** An opt-in given for the source's address does not count for the target's. */
  'consent_not_moved',
  'referral_rejected',
  'referral_code_disabled',
  'automation_ended',
  'tags_dropped',
  'metadata_dropped',
] as const;
export type CustomerMergeWarningCode = (typeof CUSTOMER_MERGE_WARNING_VALUES)[number];

const Moved = z.partialRecord(z.enum(CUSTOMER_MERGE_MOVED_VALUES), z.number().int());

export const CustomerMergeResultSchema = z.object({
  target: CustomerSchema,
  moved: Moved,
  warnings: z.array(
    z.object({
      code: z.enum(CUSTOMER_MERGE_WARNING_VALUES),
      count: z.number().int(),
      detail: z.string().nullable(),
    }),
  ),
  dry_run: z.boolean(),
});
export type CustomerMergeResult = z.infer<typeof CustomerMergeResultSchema>;

const Signals = z.array(z.enum(DUPLICATE_SIGNAL_VALUES));
/** 0 to 1, two decimals. */
const Score = z.number().min(0).max(1);

export const customerDuplicates = registry.define({
  name: 'customer.duplicates',
  surface: 'admin',
  kind: 'get',
  title: 'Likely duplicates of a customer',
  summary:
    'Up to 20 active or disabled customers who look like the same person, the likeliest first, with the signals that say so: similar email, same phone, shared address, same name and postal code, or a linked sign-in with the email.',
  input: z.object({ id: Reference }),
  output: z.object({
    items: z.array(z.object({ customer: CustomerSchema, score: Score, signals: Signals })),
  }),
  permissions: ['customers:read'],
  http: { method: 'GET', path: '/customer/{id}/duplicates' },
});

export const CustomerDuplicatePairSchema = z.object({
  customers: z.tuple([CustomerSchema, CustomerSchema]),
  score: Score,
  signals: Signals,
});
export type CustomerDuplicatePair = z.infer<typeof CustomerDuplicatePairSchema>;

export const customerDuplicatesReport = registry.define({
  name: 'customer.duplicates_report',
  surface: 'admin',
  kind: 'list',
  title: 'Likely duplicate customers',
  summary:
    'Pairs of customers who look like the same person, the likeliest first, at most 1 000. `min_score` (0.6 by default) asks for surer or looser pairs.',
  input: listInput({ min_score: z.coerce.number().min(0.5).max(1).optional() }),
  output: listOutput(CustomerDuplicatePairSchema),
  permissions: ['customers:read'],
  http: { method: 'GET', path: '/customer-duplicates' },
});

export const customerMerge = registry.define({
  name: 'customer.merge',
  surface: 'admin',
  kind: 'action',
  title: 'Merge two customers',
  summary:
    'Moves everything of the source customer (orders, credit, points, reviews, addresses, sign-in and the rest) to the target and closes the source. Cannot be undone. `dry_run` answers what would move and the conflicts without changing anything; otherwise `confirm_text` must be the email of the target. The target keeps its email and its own profile values; blanks are filled from the source, and `field_overrides` takes the source’s value of a field.',
  input: z.object({
    source_id: Reference,
    target_id: Reference,
    field_overrides: z
      .partialRecord(z.enum(CUSTOMER_MERGE_FIELD_VALUES), z.literal('source'))
      .optional(),
    reason: z.string().trim().max(500).optional(),
    dry_run: z.boolean().optional(),
    confirm_text: z.string().max(254).optional(),
  }),
  output: CustomerMergeResultSchema,
  permissions: ['customers:write', 'customers:merge'],
  destructive: true,
});

export const customerMerged = eventRegistry.define({
  type: 'customer.merged',
  emitterModule: 'F14',
  subjectType: 'customer',
  description:
    'Two customers were merged: the data of the source now belongs to the target, which is the subject.',
  data: z.object({
    source_customer_id: z.string(),
    target_customer_id: z.string(),
    moved: Moved,
  }),
  sample: {
    source_customer_id: 'cus_3KqX7mQ2nWc9RtYb1KzLpE',
    target_customer_id: 'cus_2KqX7mQ2nWc9RtYb1KzLpE',
    moved: { orders: 3, addresses: 1 },
  },
  requiredPermission: 'customers:read',
});
