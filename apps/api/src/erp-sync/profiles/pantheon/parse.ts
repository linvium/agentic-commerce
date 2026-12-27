import { ApiError, erpSyncError } from '@commerce/contracts';
import type { z } from 'zod';
import {
  MAX_RECORDS,
  type CategoryRecord,
  type Dataset,
  type Parsed,
  type PushBatch,
  type StockRecord,
} from '../../canonical.js';
import { EnvelopeSchema, KategorijaSchema, PodkategorijaSchema, ZalihaSchema } from './schemas.js';

/** Pantheon dataset name → canonical dataset. */
export const PANTHEON_DATASETS: Readonly<Record<string, Dataset>> = {
  kategorije: 'categories',
  zaliha: 'stock',
};

/** The record's natural key as the ERP sent it, or its position when it has none. */
function keyOf(raw: unknown, index: number): string {
  const value = (raw as { sifra?: unknown } | null)?.sifra;
  return typeof value === 'string' || typeof value === 'number'
    ? String(value)
    : `#${String(index)}`;
}

const fieldOf = (error: z.ZodError) => error.issues[0]?.path.map(String).join('.') ?? '';

function refused(index: number, key: string, error: z.ZodError): Parsed<never> {
  return { index, key, ok: false, code: 'INVALID_RECORD', field: fieldOf(error) };
}

function stock(raw: unknown, index: number): Parsed<StockRecord> {
  const parsed = ZalihaSchema.safeParse(raw);
  if (!parsed.success) return refused(index, keyOf(raw, index), parsed.error);
  const { sifra, kolicina } = parsed.data;
  return { index, key: sifra, ok: true, record: { sku: sifra, quantity: kolicina } };
}

/** One Pantheon category is several records: itself and its subcategories (§9.1). */
function categories(raw: unknown, index: number): Parsed<CategoryRecord>[] {
  const parsed = KategorijaSchema.safeParse(raw);
  if (!parsed.success) return [refused(index, keyOf(raw, index), parsed.error)];
  const { sifra, naziv, podkategorije } = parsed.data;
  const parent: Parsed<CategoryRecord> = {
    index,
    key: sifra,
    ok: true,
    record: { code: sifra, name: naziv, parent_code: null },
  };
  const children = (podkategorije ?? []).map((child, position): Parsed<CategoryRecord> => {
    const sub = PodkategorijaSchema.safeParse(child);
    const key = `${sifra}/${keyOf(child, position)}`;
    if (!sub.success) return refused(index, key, sub.error);
    return {
      index,
      key,
      ok: true,
      record: { code: sub.data.sifra, name: sub.data.naziv, parent_code: sifra },
    };
  });
  return [parent, ...children];
}

export function parsePantheonPush(body: Record<string, unknown>): PushBatch {
  const envelope = EnvelopeSchema.safeParse(body);
  if (!envelope.success) {
    throw new ApiError({ code: 'INVALID', field: fieldOf(envelope.error) });
  }
  const { dataset: name, izvezeno, podaci } = envelope.data;
  const dataset = Object.hasOwn(PANTHEON_DATASETS, name) ? PANTHEON_DATASETS[name] : undefined;
  if (!dataset) throw erpSyncError('ERP_SYNC_DATASET_UNKNOWN', 'dataset');
  const max = MAX_RECORDS[dataset];
  if (podaci.length > max) throw erpSyncError('ERP_SYNC_TOO_MANY_RECORDS', 'podaci', { max });
  const asOf = izvezeno === undefined ? new Date() : new Date(izvezeno);
  switch (dataset) {
    case 'categories':
      return { dataset, asOf, records: podaci.flatMap(categories) };
    case 'stock':
      return { dataset, asOf, records: podaci.map(stock) };
  }
}
