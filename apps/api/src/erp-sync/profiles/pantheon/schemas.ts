import { z } from 'zod';

// F24 addendum §9.1: the JSON Pantheon sends. Field names are Serbian; unknown fields are ignored.

const sifra = z.string().min(1).max(16);

export const EnvelopeSchema = z.object({
  dataset: z.string().min(1),
  izvezeno: z.iso.datetime({ offset: true }).optional(),
  podaci: z.array(z.unknown()).min(1),
});

export const KategorijaSchema = z.object({
  sifra,
  naziv: z.string().trim().min(1).max(250),
  podkategorije: z.array(z.unknown()).optional(),
});

export const PodkategorijaSchema = z.object({
  sifra,
  naziv: z.string().trim().min(1).max(250),
});

export const ZalihaSchema = z.object({
  sifra,
  kolicina: z.number().int().min(-1_000_000_000).max(1_000_000_000),
});

/** An absent, null or empty value of an optional field. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === null || value === '' ? undefined : value), schema.optional());

const Weight = optional(z.number().min(0).max(100_000));
const LegacyId = optional(z.union([z.string(), z.number()]));

export const ArtikalSchema = z.object({
  sifra,
  naziv: z.string().trim().min(1).max(250),
  aktivan: z.boolean(),
  barkodovi: optional(z.array(z.string().trim().max(64)).max(20)),
  jedinica_mjere: optional(z.string().max(32)),
  kategorija_sifra: optional(sifra),
  podkategorija_sifra: optional(sifra),
  pdv_procenat: optional(z.number().min(0).max(100)),
  tezina_neto: Weight,
  tezina_bruto: Weight,
  opis: optional(z.string().max(50_000)),
  stari_web_id: LegacyId,
  stari_web_iid: LegacyId,
});

const Money = z.number().min(0).max(999_999_999);
const OptionalMoney = optional(Money);

export const CijenaSchema = z
  .object({ sifra, cijena_bez_pdv: OptionalMoney, mpc_sa_pdv: OptionalMoney })
  .refine((a) => a.cijena_bez_pdv !== undefined || a.mpc_sa_pdv !== undefined, {
    path: ['cijena_bez_pdv'],
  });

export const CijenaGrupeSchema = z
  .object({
    pricelist_cid: z.union([z.string().min(1).max(32), z.number().int()]),
    sifra,
    cijena_bez_pdv: OptionalMoney,
    cijena_sa_pdv: OptionalMoney,
  })
  .refine((a) => a.cijena_bez_pdv !== undefined || a.cijena_sa_pdv !== undefined, {
    path: ['cijena_bez_pdv'],
  });

const DocumentNumber = z.union([z.string().trim().min(1).max(64), z.number().int().min(0)]);

export const PreuzetaSchema = z.object({ broj: DocumentNumber, pantheon_broj: DocumentNumber });

export const StatusSchema = z.object({
  broj: DocumentNumber,
  status: z.enum(['otkazana', 'poslana']),
  broj_posiljke: optional(z.union([z.string().trim().min(1).max(100), z.number().int().min(0)])),
  kurir: optional(z.string().trim().max(40)),
  napomena: optional(z.string().max(1000)),
});
