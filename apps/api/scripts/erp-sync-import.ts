import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

// F24 addendum §12: the one-off first load from the ERP's export files. An HTTP client of the push
// endpoint, nothing more: it imports no server code.
//
//   pnpm --filter @commerce/api erp-sync:import --dir <folder> --base-url <url> --key <rk_…>

/** In the order they depend on each other, with the limits of §7.3. */
const DATASETS = [
  { name: 'kategorije', file: '4_kategorije.json', max: 500 },
  { name: 'artikli', file: '1_artikli.json', max: 500 },
  { name: 'cijene', file: '2_cijene.json', max: 2000 },
  { name: 'zaliha', file: '3_zaliha.json', max: 2000 },
] as const;

/** Room for the envelope under the gateway's 1 MB body limit. */
const MAX_BYTES = 900_000;

export type ImportOptions = {
  dir: string;
  baseUrl: string;
  key: string;
  only?: readonly string[];
  log?: (line: string) => void;
};

export type ImportedRecord = {
  dataset: string;
  /** Position in the file's `podaci`. */
  index: number;
  key: string;
  status: string;
  code: string;
  field?: string;
  details?: unknown;
};

export type ImportTotals = {
  received: number;
  applied: number;
  unchanged: number;
  rejected: number;
  records: ImportedRecord[];
};

type PushSummary = {
  received: number;
  applied: number;
  unchanged: number;
  rejected: number;
  results: Omit<ImportedRecord, 'dataset'>[];
};

/** Consecutive slices that fit both the record limit and the body limit. */
export function chunk(records: readonly unknown[], max: number): unknown[][] {
  const chunks: unknown[][] = [];
  let current: unknown[] = [];
  let bytes = 0;
  for (const record of records) {
    const size = Buffer.byteLength(JSON.stringify(record)) + 1;
    if (current.length === max || (current.length > 0 && bytes + size > MAX_BYTES)) {
      chunks.push(current);
      current = [];
      bytes = 0;
    }
    current.push(record);
    bytes += size;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

async function read(path: string): Promise<{ izvezeno?: string; podaci: unknown[] }> {
  const text = await readFile(path, 'utf8');
  const value = JSON.parse(text.replace(/^\uFEFF/, '')) as unknown;
  const document = (Array.isArray(value) ? { podaci: value } : value) as {
    izvezeno?: unknown;
    podaci?: unknown;
  };
  if (!Array.isArray(document.podaci)) throw new Error(`${path} has no "podaci" array.`);
  return {
    podaci: document.podaci,
    ...(typeof document.izvezeno === 'string' ? { izvezeno: document.izvezeno } : {}),
  };
}

export async function runImport(options: ImportOptions): Promise<ImportTotals> {
  const log = options.log ?? (() => undefined);
  const wanted = DATASETS.filter((dataset) => options.only?.includes(dataset.name) ?? true);
  const unknown = options.only?.filter((name) => !DATASETS.some((d) => d.name === name)) ?? [];
  if (unknown.length > 0) throw new Error(`Unknown dataset: ${unknown.join(', ')}`);

  // Every file is read before anything is sent, so a missing one stops the run at the start.
  const files = await Promise.all(
    wanted.map(async (dataset) => ({
      ...dataset,
      document: await read(join(options.dir, dataset.file)),
    })),
  );

  const url = `${options.baseUrl.replace(/\/+$/, '')}/admin/api/erp-sync/push`;
  const totals: ImportTotals = { received: 0, applied: 0, unchanged: 0, rejected: 0, records: [] };
  for (const { name, max, document } of files) {
    const chunks = chunk(document.podaci, max);
    let offset = 0;
    for (const [number, podaci] of chunks.entries()) {
      const response = await fetch(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${options.key}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          dataset: name,
          ...(document.izvezeno === undefined ? {} : { izvezeno: document.izvezeno }),
          podaci,
        }),
      });
      const body = await response.text();
      if (!response.ok) {
        throw new Error(`${name}: HTTP ${String(response.status)} ${body.slice(0, 2000)}`);
      }
      const summary = JSON.parse(body) as PushSummary;
      totals.received += summary.received;
      totals.applied += summary.applied;
      totals.unchanged += summary.unchanged;
      totals.rejected += summary.rejected;
      totals.records.push(
        ...summary.results.map((result) => ({
          ...result,
          dataset: name,
          index: offset + result.index,
        })),
      );
      offset += podaci.length;
      log(
        `${name} ${String(number + 1)}/${String(chunks.length)}: received ${String(summary.received)}, ` +
          `applied ${String(summary.applied)}, unchanged ${String(summary.unchanged)}, ` +
          `rejected ${String(summary.rejected)}`,
      );
    }
  }
  await writeFile(
    join(options.dir, 'import-report.json'),
    `${JSON.stringify(totals, null, 2)}\n`,
    'utf8',
  );
  return totals;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    // pnpm passes a `--` through to the script.
    args: process.argv.slice(2).filter((argument) => argument !== '--'),
    options: {
      dir: { type: 'string' },
      'base-url': { type: 'string' },
      key: { type: 'string' },
      only: { type: 'string' },
    },
  });
  const key = values.key ?? process.env['ERP_SYNC_KEY'];
  if (!values.dir || !values['base-url'] || !key) {
    throw new Error(
      'Usage: erp-sync:import --dir <folder> --base-url <url> --key <rk_…> [--only kategorije,artikli,cijene,zaliha]',
    );
  }
  await runImport({
    // pnpm runs the script in the package folder; a relative path means the caller's.
    dir: resolve(process.env['INIT_CWD'] ?? '.', values.dir),
    baseUrl: values['base-url'],
    key,
    ...(values.only === undefined ? {} : { only: values.only.split(',').map((s) => s.trim()) }),
    log: (line) => process.stdout.write(`${line}\n`),
  });
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === import.meta.filename) {
  main().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
