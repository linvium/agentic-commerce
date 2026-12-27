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
};
