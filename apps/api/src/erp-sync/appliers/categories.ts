import {
  ApiError,
  categoryCreate,
  categoryGet,
  categoryUpdate,
  type Category,
} from '@commerce/contracts';
import type { BatchOf, CategoryRecord } from '../canonical.js';
import { invoke } from '../../gateway/invoke.js';
import type { ApplierInput } from './applier.js';
import { eachRecord, type Outcome } from './run.js';

// F24 addendum §8.1. A top category's external reference is its code, a subcategory's
// `<parent>/<code>`: the same subcategory code exists under several parents.

const referenceOf = (record: CategoryRecord) =>
  record.parent_code === null ? record.code : `${record.parent_code}/${record.code}`;

export async function applyCategories(
  batch: BatchOf<'categories'>,
  { runtime, context }: ApplierInput,
): Promise<Outcome[]> {
  async function find(reference: string): Promise<Category | null> {
    try {
      return await invoke(runtime.handlers, categoryGet, { id: `ext:${reference}` }, context);
    } catch (error) {
      if (error instanceof ApiError && error.items[0]?.code === 'NOT_FOUND') return null;
      throw error;
    }
  }

  // Parents first; `sort` is stable, so the ERP's order is kept otherwise.
  const depth = (record: (typeof batch.records)[number]) =>
    record.ok && record.record.parent_code !== null ? 1 : 0;
  const ordered = [...batch.records].sort((a, b) => depth(a) - depth(b));

  return eachRecord(ordered, async (record) => {
    const reference = referenceOf(record);
    const found = await find(reference);
    if (!found) {
      await invoke(
        runtime.handlers,
        categoryCreate,
        {
          name: record.name,
          external_reference: reference,
          ...(record.parent_code === null ? {} : { parent_id: `ext:${record.parent_code}` }),
        },
        context,
      );
      return { status: 'applied' };
    }
    if (found.name === record.name) return { status: 'unchanged' };
    await invoke(runtime.handlers, categoryUpdate, { id: found.id, name: record.name }, context);
    return { status: 'applied' };
  });
}
