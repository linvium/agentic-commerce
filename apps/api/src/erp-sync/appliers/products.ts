import {
  ApiError,
  categoryGet,
  channelGet,
  productArchive,
  productCreate,
  productGet,
  productTypeGet,
  productUpdate,
  taxClassGet,
  taxClassList,
  variantUpdate,
  type Product,
  type Variant,
} from '@commerce/contracts';
import { invoke } from '../../gateway/invoke.js';
import { normalizeGtin, normalizeText } from '../../products/rules.js';
import type { BatchOf, ProductRecord } from '../canonical.js';
import { requiredReference, type ErpSyncSettings } from '../settings.js';
import type { ApplierInput } from './applier.js';
import { eachRecord, type Applied, type Outcome } from './run.js';

// F24 addendum §8.2. The ERP's article code is the product's external reference and the SKU of its
// one variant; on an existing product only `product_update_fields` are overwritten.

const isNotFound = (error: unknown): boolean =>
  error instanceof ApiError && error.items[0]?.code === 'NOT_FOUND';

/** The record of another module, or null; each reference is read once per push. */
function reader(read: (reference: string) => Promise<{ id: string }>) {
  const seen = new Map<string, string | null>();
  return async (reference: string): Promise<string | null> => {
    let id = seen.get(reference);
    if (id === undefined) {
      try {
        id = (await read(reference)).id;
      } catch (error) {
        if (!isNotFound(error)) throw error;
        id = null;
      }
      seen.set(reference, id);
    }
    return id;
  };
}

const escapeHtml = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** The ERP's plain text as a rich text document: one paragraph per line. */
function documentOf(text: string) {
  const blocks = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .map((line) => ({ type: 'paragraph', data: { text: escapeHtml(line) } }));
  return { blocks };
}

function gtinOf(record: ProductRecord): { gtin?: string; warnings: string[] } {
  const first = record.barcodes[0];
  if (first === undefined) return { warnings: [] };
  try {
    return { gtin: normalizeGtin(first, 'gtin').gtin, warnings: [] };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { warnings: ['INVALID_BARCODE'] };
  }
}

/** The shipping weight: gross, else net. Kilograms to three decimals. */
function weightOf(record: ProductRecord) {
  const kg = record.weight_gross_kg ?? record.weight_net_kg;
  return kg === undefined ? undefined : { value: kg.toFixed(3), unit: 'kg' as const };
}

export async function applyProducts(
  batch: BatchOf<'products'>,
  { runtime, context, settings }: ApplierInput,
): Promise<Outcome[]> {
  const { handlers } = runtime;
  const channel = await requiredReference('channel', settings.channel, (id) =>
    invoke(handlers, channelGet, { id }, context),
  );
  const productType = await requiredReference('product_type', settings.product_type, (id) =>
    invoke(handlers, productTypeGet, { id }, context),
  );
  const categoryId = reader((id) => invoke(handlers, categoryGet, { id }, context));
  // `tax_class.get` reads an id or a code; an external reference is found in the list.
  const taxClassId = reader(async (reference) => {
    if (!reference.startsWith('ext:')) {
      return invoke(handlers, taxClassGet, { id: reference }, context);
    }
    const { items } = await invoke(handlers, taxClassList, {}, context);
    const found = items.find((item) => item.external_reference === reference.slice(4));
    if (!found) throw new ApiError({ code: 'NOT_FOUND', field: 'tax_class' });
    return found;
  });

  async function find(sku: string): Promise<Product | null> {
    try {
      return await invoke(handlers, productGet, { id: `ext:${sku}` }, context);
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  /** What the record names in our catalog, with a warning for what it names in vain. */
  async function references(record: ProductRecord) {
    const warnings: string[] = [];
    let category: string | undefined;
    if (record.category_code !== undefined) {
      const path =
        record.subcategory_code === undefined
          ? record.category_code
          : `${record.category_code}/${record.subcategory_code}`;
      category = (await categoryId(`ext:${path}`)) ?? undefined;
      if (category === undefined) warnings.push('UNKNOWN_CATEGORY');
    }
    let taxClass: string | undefined;
    if (record.tax_percent !== undefined) {
      const reference = settings.tax_classes?.[String(record.tax_percent)];
      taxClass = reference === undefined ? undefined : ((await taxClassId(reference)) ?? undefined);
      if (taxClass === undefined) warnings.push('UNKNOWN_TAX_CLASS');
    }
    return { category, taxClass, warnings };
  }

  async function create(record: ProductRecord): Promise<Applied> {
    if (!record.active) return { status: 'unchanged', warnings: ['INACTIVE_NOT_CREATED'] };
    const { category, taxClass, warnings } = await references(record);
    const barcode = gtinOf(record);
    const weight = weightOf(record);
    await invoke(
      handlers,
      productCreate,
      {
        product_type: productType.id,
        name: record.name,
        external_reference: record.sku,
        ...(category === undefined ? {} : { primary_category: category }),
        ...(taxClass === undefined ? {} : { tax_class: taxClass }),
        ...(record.description === undefined
          ? {}
          : { description: documentOf(record.description) }),
        metadata: {
          erp: {
            ...(record.unit === undefined ? {} : { unit: record.unit }),
            barcodes: record.barcodes,
            ...(record.legacy === undefined ? {} : { legacy: record.legacy }),
          },
        },
        // Unpublished by default; saying so would need `products:publish`.
        channel_listings: [{ channel: channel.id }],
        variants: [
          {
            sku: record.sku,
            ...(barcode.gtin === undefined ? {} : { gtin: barcode.gtin }),
            ...(weight === undefined ? {} : { weight }),
          },
        ],
      },
      context,
    );
    return { status: 'applied', warnings: [...warnings, ...barcode.warnings] };
  }

  const variantOf = (product: Product, sku: string): Variant | undefined =>
    product.variants.find((variant) => variant.sku === sku) ??
    (product.variants.length === 1 ? product.variants[0] : undefined);

  async function update(
    record: ProductRecord,
    product: Product,
    fields: ReadonlySet<ErpSyncSettings['product_update_fields'][number]>,
  ): Promise<Applied> {
    const { category, taxClass, warnings } = await references(record);
    let changed = false;

    const patch = {
      ...(fields.has('name') && normalizeText(record.name) !== product.name
        ? { name: record.name }
        : {}),
      ...(fields.has('category') && category !== undefined && category !== product.primary_category
        ? { primary_category: category }
        : {}),
      ...(fields.has('tax_class') && taxClass !== undefined && taxClass !== product.tax_class
        ? { tax_class: taxClass }
        : {}),
    };
    if (Object.keys(patch).length > 0) {
      await invoke(handlers, productUpdate, { id: product.id, ...patch }, context);
      changed = true;
    }

    const variant = variantOf(product, record.sku);
    if (variant) {
      const barcode = fields.has('barcode') ? gtinOf(record) : { warnings: [] };
      warnings.push(...barcode.warnings);
      const weight = fields.has('weight') ? weightOf(record) : undefined;
      const variantPatch = {
        ...(barcode.gtin !== undefined && barcode.gtin !== variant.gtin
          ? { gtin: barcode.gtin }
          : {}),
        ...(weight !== undefined &&
        Math.abs(Number(weight.value) * 1000 - Number(variant.weight_grams ?? 0)) > 0.001
          ? { weight }
          : {}),
      };
      if (Object.keys(variantPatch).length > 0) {
        await invoke(handlers, variantUpdate, { id: variant.id, ...variantPatch }, context);
        changed = true;
      }
    }

    // The ERP takes a product off the storefront; only a person publishes one.
    if (fields.has('active') && !record.active && product.status !== 'archived') {
      await invoke(handlers, productArchive, { id: product.id }, context);
      changed = true;
    }
    return { status: changed ? 'applied' : 'unchanged', warnings };
  }

  const fields = new Set(settings.product_update_fields);
  return eachRecord(batch.records, async (record) => {
    const found = await find(record.sku);
    return found ? update(record, found, fields) : create(record);
  });
}
