import { z } from 'zod';

// F24 addendum §6: the ERP-neutral form of one pushed record. A profile produces these; the
// appliers read nothing else of the ERP's JSON.

const Code = z.string().min(1).max(16);

export const CategoryRecordSchema = z.object({
  code: Code,
  name: z.string().min(1).max(250),
  parent_code: Code.nullable(),
});
export type CategoryRecord = z.infer<typeof CategoryRecordSchema>;

const Text = z.string().min(1).max(250);

export const ProductRecordSchema = z.object({
  sku: Code,
  name: Text,
  active: z.boolean(),
  barcodes: z.array(z.string().min(1).max(64)).max(20),
  unit: z.string().min(1).max(32).optional(),
  category_code: Code.optional(),
  subcategory_code: Code.optional(),
  tax_percent: z.number().min(0).max(100).optional(),
  weight_net_kg: z.number().positive().optional(),
  weight_gross_kg: z.number().positive().optional(),
  description: z.string().min(1).max(50_000).optional(),
  legacy: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
});
export type ProductRecord = z.infer<typeof ProductRecordSchema>;

/** A non-negative decimal string with up to four decimals. */
const Amount = z.string().regex(/^\d{1,12}(\.\d{1,4})?$/);

const amounts = { net: Amount.optional(), gross: Amount.optional() };

export const PriceRecordSchema = z.object({ sku: Code, ...amounts });
export type PriceRecord = z.infer<typeof PriceRecordSchema>;

export const GroupPriceRecordSchema = z.object({
  group_code: z.string().min(1).max(32),
  sku: Code,
  ...amounts,
});
export type GroupPriceRecord = z.infer<typeof GroupPriceRecordSchema>;

export const StockRecordSchema = z.object({
  sku: Code,
  quantity: z.number().int().min(-1_000_000_000).max(1_000_000_000),
});
export type StockRecord = z.infer<typeof StockRecordSchema>;

export const OrderAckRecordSchema = z.object({
  order_number: z.string().min(1).max(64),
  erp_number: z.string().min(1).max(255),
});
export type OrderAckRecord = z.infer<typeof OrderAckRecordSchema>;

export const OrderStatusRecordSchema = z.object({
  order_ref: z.string().min(1).max(255),
  status: z.enum(['cancelled', 'shipped']),
  tracking_number: z.string().min(1).max(100).optional(),
  carrier: z.string().min(1).max(40).optional(),
  note: z.string().max(1000).optional(),
});
export type OrderStatusRecord = z.infer<typeof OrderStatusRecordSchema>;

export type ExportAddress = {
  first_name: string | null;
  last_name: string | null;
  company: string | null;
  street: string;
  postal_code: string | null;
  city: string;
  country: string;
  phone: string | null;
};

/** §6: one order on its way to the ERP. Amounts are decimal strings. */
export type OrderExport = {
  number: string;
  id: string;
  placed_at: string;
  status: string;
  currency: string;
  payment_method_key: string | null;
  paid: boolean;
  customer: {
    id: string | null;
    is_company: boolean;
    first_name: string | null;
    last_name: string | null;
    company: string | null;
    email: string | null;
    phone: string | null;
    vat_id: string | null;
    jib: string | null;
    group_ids: string[];
  };
  shipping_address: ExportAddress | null;
  billing_address: ExportAddress | null;
  customer_note: string | null;
  lines: {
    position: number;
    sku: string;
    name: string;
    quantity: number;
    unit_base_net: string;
    unit_net: string;
    discount_percent: string;
    tax_percent: string;
    total_gross: string;
  }[];
  shipping: { net: string; gross: string };
  total_gross: string;
};

/** A record the profile read: valid, or refused with the field that is wrong. */
export type Parsed<R> =
  | { index: number; key: string; ok: true; record: R }
  | { index: number; key: string; ok: false; code: 'INVALID_RECORD'; field: string };

export type DatasetRecords = {
  categories: CategoryRecord;
  products: ProductRecord;
  prices: PriceRecord;
  group_prices: GroupPriceRecord;
  stock: StockRecord;
  order_acks: OrderAckRecord;
  order_statuses: OrderStatusRecord;
};
export type Dataset = keyof DatasetRecords;

export type PushBatch = {
  [D in Dataset]: { dataset: D; asOf: Date; records: Parsed<DatasetRecords[D]>[] };
}[Dataset];

export type BatchOf<D extends Dataset> = Extract<PushBatch, { dataset: D }>;

/** §7.3: records of the ERP's envelope in one push. */
export const MAX_RECORDS: Readonly<Record<Dataset, number>> = {
  categories: 500,
  products: 500,
  prices: 2000,
  group_prices: 2000,
  stock: 2000,
  order_acks: 2000,
  order_statuses: 2000,
};
