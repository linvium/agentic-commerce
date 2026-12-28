import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chunk, runImport } from '../scripts/erp-sync-import.js';
import { startErpFixture, type ErpFixture } from './support/erp-sync.js';

/** F24 addendum, slice F24.24: AC-27. */

let erp: ErpFixture;
let dir: string;
let baseUrl: string;

const FILES: Record<string, unknown[]> = {
  '4_kategorije.json': [
    { sifra: '70', naziv: 'Torbe', podkategorije: [{ sifra: '71', naziv: 'Ruksaci' }] },
  ],
  '1_artikli.json': [
    {
      sifra: '60001',
      naziv: 'Probni ruksak',
      aktivan: true,
      kategorija_sifra: '70',
      podkategorija_sifra: '71',
    },
  ],
  '2_cijene.json': [{ sifra: '60001', mpc_sa_pdv: 59.9 }],
  '3_zaliha.json': [
    { sifra: '60001', kolicina: 4 },
    { sifra: 'NEMA', kolicina: 1 },
  ],
};

beforeAll(async () => {
  erp = await startErpFixture('erp-sync-import', {});
  const { port } = erp.app.app.getHttpServer().address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${String(port)}`;
  dir = await mkdtemp(join(tmpdir(), 'erp-import-'));
  for (const [file, podaci] of Object.entries(FILES)) {
    await writeFile(
      join(dir, file),
      JSON.stringify({ izvezeno: '2026-12-01T08:00:00+01:00', broj_zapisa: podaci.length, podaci }),
    );
  }
}, 240_000);

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
  await erp.app.stop();
});

describe('import command', () => {
  it('loads the four files and applies nothing the second time (AC-27)', async () => {
    const run = () => runImport({ dir, baseUrl, key: erp.erpKey });

    const first = await run();
    expect(first).toMatchObject({ received: 6, applied: 5, rejected: 1 });
    expect(first.records).toEqual([
      expect.objectContaining({ dataset: 'zaliha', index: 1, key: 'NEMA', code: 'UNKNOWN_SKU' }),
    ]);
    const report = JSON.parse(await readFile(join(dir, 'import-report.json'), 'utf8')) as unknown;
    expect(report).toEqual(first);

    const second = await run();
    expect(second).toMatchObject({ applied: 0, unchanged: 5, rejected: 1 });
  });

  it('splits by the record limit and by the body size', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    const big = 'x'.repeat(400_000);
    expect(chunk([big, big, big], 500).map((part) => part.length)).toEqual([2, 1]);
  });
});
