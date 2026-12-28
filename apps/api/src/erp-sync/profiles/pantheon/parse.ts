import { ApiError, erpSyncError } from '@commerce/contracts';
import type { z } from 'zod';
import {
  MAX_RECORDS,
  type CategoryRecord,
  type Dataset,
  type GroupPriceRecord,
  type OrderAckRecord,
  type OrderStatusRecord,
  type Parsed,
  type PriceRecord,
  type ProductRecord,
  type PushBatch,
  type StockRecord,
} from '../../canonical.js';
import {
  ArtikalSchema,
  CijenaGrupeSchema,
  CijenaSchema,
  EnvelopeSchema,
  KategorijaSchema,
  PodkategorijaSchema,
  PreuzetaSchema,
  StatusSchema,
  ZalihaSchema,
} from './schemas.js';

/** Pantheon dataset name → canonical dataset. */
export const PANTHEON_DATASETS: Readonly<Record<string, Dataset>> = {
  kategorije: 'categories',
  artikli: 'products',
  cijene: 'prices',
  cijene_grupa: 'group_prices',
  zaliha: 'stock',
  narudzbe_preuzete: 'order_acks',
  narudzbe_status: 'order_statuses',
};

/** The record's natural key as the ERP sent it, or its position when it has none. */
function keyOf(raw: unknown, index: number, field: 'sifra' | 'broj' = 'sifra'): string {
  const value = (raw as Partial<Record<typeof field, unknown>> | null)?.[field];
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

function product(raw: unknown, index: number): Parsed<ProductRecord> {
  const parsed = ArtikalSchema.safeParse(raw);
  if (!parsed.success) return refused(index, keyOf(raw, index), parsed.error);
  const a = parsed.data;
  const legacy = {
    ...(a.stari_web_id === undefined ? {} : { stari_web_id: a.stari_web_id }),
    ...(a.stari_web_iid === undefined ? {} : { stari_web_iid: a.stari_web_iid }),
  };
  return {
    index,
    key: a.sifra,
    ok: true,
    record: {
      sku: a.sifra,
      name: a.naziv,
      active: a.aktivan,
      barcodes: (a.barkodovi ?? []).filter((barcode) => barcode !== ''),
      ...(a.jedinica_mjere === undefined ? {} : { unit: a.jedinica_mjere }),
      ...(a.kategorija_sifra === undefined ? {} : { category_code: a.kategorija_sifra }),
      ...(a.podkategorija_sifra === undefined ? {} : { subcategory_code: a.podkategorija_sifra }),
      ...(a.pdv_procenat === undefined ? {} : { tax_percent: a.pdv_procenat }),
      // Zero is how the ERP says it has no weight.
      ...(a.tezina_neto ? { weight_net_kg: a.tezina_neto } : {}),
      ...(a.tezina_bruto ? { weight_gross_kg: a.tezina_bruto } : {}),
      ...(a.opis === undefined ? {} : { description: a.opis }),
      ...(Object.keys(legacy).length === 0 ? {} : { legacy }),
    },
  };
}

/** A JSON number of the ERP as a decimal string with at most four decimals. */
const decimal = (value: number): string => value.toFixed(4).replace(/\.?0+$/, '');

const amountsOf = (net: number | undefined, gross: number | undefined) => ({
  ...(net === undefined ? {} : { net: decimal(net) }),
  ...(gross === undefined ? {} : { gross: decimal(gross) }),
});

function price(raw: unknown, index: number): Parsed<PriceRecord> {
  const parsed = CijenaSchema.safeParse(raw);
  if (!parsed.success) return refused(index, keyOf(raw, index), parsed.error);
  const { sifra, cijena_bez_pdv, mpc_sa_pdv } = parsed.data;
  return {
    index,
    key: sifra,
    ok: true,
    record: { sku: sifra, ...amountsOf(cijena_bez_pdv, mpc_sa_pdv) },
  };
}

function groupPrice(raw: unknown, index: number): Parsed<GroupPriceRecord> {
  const parsed = CijenaGrupeSchema.safeParse(raw);
  if (!parsed.success) return refused(index, keyOf(raw, index), parsed.error);
  const { pricelist_cid, sifra, cijena_bez_pdv, cijena_sa_pdv } = parsed.data;
  return {
    index,
    key: sifra,
    ok: true,
    record: {
      group_code: String(pricelist_cid),
      sku: sifra,
      ...amountsOf(cijena_bez_pdv, cijena_sa_pdv),
    },
  };
}

function orderAck(raw: unknown, index: number): Parsed<OrderAckRecord> {
  const parsed = PreuzetaSchema.safeParse(raw);
  if (!parsed.success) return refused(index, keyOf(raw, index, 'broj'), parsed.error);
  const orderNumber = String(parsed.data.broj);
  return {
    index,
    key: orderNumber,
    ok: true,
    record: { order_number: orderNumber, erp_number: String(parsed.data.pantheon_broj) },
  };
}

function orderStatus(raw: unknown, index: number): Parsed<OrderStatusRecord> {
  const parsed = StatusSchema.safeParse(raw);
  if (!parsed.success) return refused(index, keyOf(raw, index, 'broj'), parsed.error);
  const { broj, status, broj_posiljke, kurir, napomena } = parsed.data;
  const orderRef = String(broj);
  return {
    index,
    key: orderRef,
    ok: true,
    record: {
      order_ref: orderRef,
      status: status === 'otkazana' ? 'cancelled' : 'shipped',
      ...(broj_posiljke === undefined ? {} : { tracking_number: String(broj_posiljke) }),
      ...(kurir === undefined || kurir === '' ? {} : { carrier: kurir }),
      ...(napomena === undefined ? {} : { note: napomena }),
    },
  };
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
    case 'products':
      return { dataset, asOf, records: podaci.map(product) };
    case 'prices':
      return { dataset, asOf, records: podaci.map(price) };
    case 'group_prices':
      return { dataset, asOf, records: podaci.map(groupPrice) };
    case 'order_acks':
      return { dataset, asOf, records: podaci.map(orderAck) };
    case 'order_statuses':
      return { dataset, asOf, records: podaci.map(orderStatus) };
    case 'stock':
      return { dataset, asOf, records: podaci.map(stock) };
  }
}
