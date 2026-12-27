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
  stock: 2000,
};
