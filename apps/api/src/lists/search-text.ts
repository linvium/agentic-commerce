import { sql, type SQL } from '@commerce/db';

const PHONE = /^\+?[\d\s().\-/]{6,}$/;

/**
 * Whether folded text (a `search_text` column, or `search_fold(name)`) holds what was typed,
 * whatever its case and accents: `petrovic` finds Petrović. A phone is found as people type it:
 * `061 123-456` matches `+38761123456`.
 */
export function searchTextHolds(column: SQL, text: string): SQL {
  const escaped = text.replaceAll(/[%_\\]/g, '\\$&');
  const holds = sql`${column} like '%' || search_fold(${escaped}) || '%'`;
  if (!PHONE.test(text)) return holds;
  const digits = text.replaceAll(/\D/g, '').replace(/^0+/, '');
  return digits === '' ? holds : sql`(${holds} or ${column} like ${`%${digits}%`})`;
}
