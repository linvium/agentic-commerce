import { ApiError } from '@commerce/contracts';
import { db } from '@commerce/db';
import type { Parsed } from '../canonical.js';

// F24 addendum §8: each record is applied in its own savepoint (D6); a refused one is reported and
// the rest of the request goes on.

export type Outcome = {
  index: number;
  key: string;
} & (
  | { status: 'applied' | 'unchanged'; warnings?: string[] }
  | { status: 'rejected'; code: string; field?: string; details?: Record<string, unknown> }
);

export type Applied = { status: 'applied' | 'unchanged'; warnings?: string[] };

export function refusal(record: { index: number; key: string }, error: ApiError): Outcome {
  const item = error.items[0];
  return {
    index: record.index,
    key: record.key,
    status: 'rejected',
    code: item?.code ?? 'INTERNAL',
    ...(item?.field === undefined ? {} : { field: item.field }),
    ...(item?.details === undefined ? {} : { details: item.details }),
  };
}

/** Records the profile refused are reported without a savepoint. */
export function invalidRecord(record: Extract<Parsed<unknown>, { ok: false }>): Outcome {
  return {
    index: record.index,
    key: record.key,
    status: 'rejected',
    code: record.code,
    field: record.field,
  };
}

export async function eachRecord<R>(
  records: readonly Parsed<R>[],
  apply: (record: R) => Promise<Applied>,
): Promise<Outcome[]> {
  const outcomes: Outcome[] = [];
  for (const parsed of records) {
    if (!parsed.ok) {
      outcomes.push(invalidRecord(parsed));
      continue;
    }
    try {
      const applied = await db.transaction(() => apply(parsed.record));
      outcomes.push({ index: parsed.index, key: parsed.key, ...applied });
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      outcomes.push(refusal(parsed, error));
    }
  }
  return outcomes;
}
