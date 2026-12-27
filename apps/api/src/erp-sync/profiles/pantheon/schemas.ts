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
