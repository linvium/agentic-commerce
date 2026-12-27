import {
  ApiError,
  channelGet,
  channelTaxConfigGet,
  priceListEntryUpsert,
  priceListGet,
  productGet,
  productTypeGet,
  taxRateList,
  variantChannelListingBulkUpdate,
  variantGet,
  type Variant,
} from '@commerce/contracts';
import { db } from '@commerce/db';
import type { OperationContext } from '../../gateway/handlers.js';
import { invoke } from '../../gateway/invoke.js';
import type { BatchOf, PriceRecord } from '../canonical.js';
import { requiredReference } from '../settings.js';
import { grossOf, netOf, round, sameAmount } from './amounts.js';
import type { ApplierInput } from './applier.js';
import { invalidRecord, refusal, type Outcome } from './run.js';

// F24 addendum §8.3, §8.4: base prices go to the variant's channel listing, group prices to the
// price list the connection maps the group to.

/** The most items of one `variant_channel_listing.bulk_update` and `price_list_entry.upsert`. */
const LISTING_CHUNK = 100;
const ENTRY_CHUNK = 500;

type Position = { index: number; key: string };
type Priced = Position & { sku: string; amount: string; current?: boolean };

const isNotFound = (error: unknown): boolean =>
  error instanceof ApiError && error.items[0]?.code === 'NOT_FOUND';

const decimalsOf = (currency: string): number =>
  new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
    .maximumFractionDigits ?? 2;

const rejected = (position: Position, code: string): Outcome => ({
  index: position.index,
  key: position.key,
  status: 'rejected',
  code,
});

/**
 * The ERP masters the prices of its channel, so a first price of a published product is its to set
 * (§10): the key itself holds only `erp_sync:push`.
 */
const asPriceMaster = (context: OperationContext): OperationContext => ({
  ...context,
  principal: {
    ...context.principal,
    permissions: new Set([...context.principal.permissions, 'products:publish' as const]),
  },
});

/** How amounts of one channel are entered, read once per push. */
async function pricingOf({ runtime, context }: ApplierInput, channelReference: string) {
  const { handlers } = runtime;
  const channel = await invoke(handlers, channelGet, { id: channelReference }, context);
  const tax = await invoke(handlers, channelTaxConfigGet, { channel_id: channel.id }, context);
  const country = channel.default_country;
  const standard =
    tax.effective_by_country.find((entry) => entry.country === country)?.standard_rate ?? null;
  const decimals = decimalsOf(channel.currency_code);
  const today = runtime.now().toISOString().slice(0, 10);
  const rates = new Map<string, string | null>();

  async function classRate(taxClass: string): Promise<string | null> {
    let rate = rates.get(taxClass);
    if (rate === undefined) {
      const { items } = await invoke(
        handlers,
        taxRateList,
        { tax_class_id: taxClass, country_codes: [country], valid_at: today },
        context,
      );
      rate = items.find((item) => item.subdivision_code === null)?.rate ?? null;
      rates.set(taxClass, rate);
    }
    return rate;
  }

  /** The VAT percent of the variant's product in the channel's default country. */
  async function rateOf(variant: Variant): Promise<string | null> {
    const product = await invoke(handlers, productGet, { id: variant.product_id }, context);
    const taxClass =
      product.tax_class ??
      (await invoke(handlers, productTypeGet, { id: product.product_type.id }, context)).tax_class
        ?.id;
    return (taxClass ? await classRate(taxClass) : null) ?? standard;
  }

  /** The amount the channel stores, or null when it has to be computed and no rate is known. */
  async function amountOf(
    record: Pick<PriceRecord, 'net' | 'gross'>,
    variant: Variant,
  ): Promise<string | null> {
    const wanted = tax.prices_entered_with_tax ? record.gross : record.net;
    if (wanted !== undefined) return round(wanted, decimals);
    const rate = await rateOf(variant);
    if (rate === null) return null;
    return tax.prices_entered_with_tax
      ? grossOf(record.net as string, rate, decimals)
      : netOf(record.gross as string, rate, decimals);
  }

  return { channel, amountOf };
}

function variantReader({ runtime, context }: ApplierInput) {
  return async (sku: string): Promise<Variant | null> => {
    try {
      return await invoke(runtime.handlers, variantGet, { id: `sku:${sku}` }, context);
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  };
}

/** Runs `write` for each chunk in a savepoint; a call the owner refused is found item by item. */
async function inChunks<T extends Position>(
  items: readonly T[],
  size: number,
  write: (chunk: readonly T[]) => Promise<Outcome[]>,
): Promise<Outcome[]> {
  const run = (chunk: readonly T[]) => db.transaction(() => write(chunk));
  const outcomes: Outcome[] = [];
  for (let start = 0; start < items.length; start += size) {
    const chunk = items.slice(start, start + size);
    try {
      outcomes.push(...(await run(chunk)));
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      for (const item of chunk) {
        try {
          outcomes.push(...(await run([item])));
        } catch (single) {
          if (!(single instanceof ApiError)) throw single;
          outcomes.push(refusal(item, single));
        }
      }
    }
  }
  return outcomes;
}

export async function applyPrices(
  batch: BatchOf<'prices'>,
  input: ApplierInput,
): Promise<Outcome[]> {
  const { runtime, context, settings } = input;
  const pricing = await requiredReference('channel', settings.channel, (id) =>
    pricingOf(input, id),
  );
  const variantOf = variantReader(input);
  const outcomes: Outcome[] = [];
  const changes: Priced[] = [];

  for (const parsed of batch.records) {
    if (!parsed.ok) {
      outcomes.push(invalidRecord(parsed));
      continue;
    }
    const { index, key, record } = parsed;
    const position = { index, key };
    const variant = await variantOf(record.sku);
    if (!variant) {
      outcomes.push(rejected(position, 'UNKNOWN_SKU'));
      continue;
    }
    const amount = await pricing.amountOf(record, variant);
    if (amount === null) {
      outcomes.push(rejected(position, 'TAX_RATE_UNKNOWN'));
      continue;
    }
    const listing = variant.channel_listings.find((l) => l.channel === pricing.channel.id);
    const price = listing?.price ?? null;
    if (price !== null && sameAmount(price, amount)) {
      outcomes.push({ ...position, status: 'unchanged' });
    } else changes.push({ ...position, sku: record.sku, amount });
  }

  const written = await inChunks(changes, LISTING_CHUNK, async (chunk) => {
    const { results } = await invoke(
      runtime.handlers,
      variantChannelListingBulkUpdate,
      {
        items: chunk.map((item) => ({
          variant: `sku:${item.sku}`,
          channel: pricing.channel.id,
          price: item.amount,
        })),
        source: 'api',
        error_policy: 'reject_failed_rows',
      },
      asPriceMaster(context),
    );
    return chunk.map((item, position): Outcome => {
      const { index, key } = item;
      const result = results[position];
      if (result?.status === 'ok') return { index, key, status: 'applied' };
      return {
        index,
        key,
        status: 'rejected',
        code: result?.error?.code ?? 'INTERNAL',
        ...(result?.error?.field === undefined ? {} : { field: result.error.field }),
      };
    });
  });
  return [...outcomes, ...written];
}

export async function applyGroupPrices(
  batch: BatchOf<'group_prices'>,
  input: ApplierInput,
): Promise<Outcome[]> {
  const { runtime, context, settings } = input;
  const variantOf = variantReader(input);
  const outcomes: Outcome[] = [];

  type List = { id: string; pricing: Awaited<ReturnType<typeof pricingOf>>; items: Priced[] };
  const lists = new Map<string, List | null>();

  async function listOf(group: string): Promise<List | null> {
    let list = lists.get(group);
    if (list !== undefined) return list;
    const reference = settings.groups?.find((entry) => entry.code === group)?.price_list;
    list = null;
    if (reference !== undefined) {
      try {
        const found = await invoke(runtime.handlers, priceListGet, { id: reference }, context);
        // A list without a channel is entered the way the ERP's channel is.
        const pricing = await requiredReference(
          'channel',
          found.channel_id ?? settings.channel,
          (id) => pricingOf(input, id),
        );
        list = { id: found.id, pricing, items: [] };
      } catch (error) {
        if (!(error instanceof ApiError) || error.items[0]?.code.endsWith('NOT_FOUND') !== true) {
          throw error;
        }
      }
    }
    lists.set(group, list);
    return list;
  }

  for (const parsed of batch.records) {
    if (!parsed.ok) {
      outcomes.push(invalidRecord(parsed));
      continue;
    }
    const { index, key, record } = parsed;
    const position = { index, key };
    const list = await listOf(record.group_code);
    if (!list) {
      outcomes.push(rejected(position, 'UNMAPPED_GROUP'));
      continue;
    }
    const variant = await variantOf(record.sku);
    if (!variant) {
      outcomes.push(rejected(position, 'UNKNOWN_SKU'));
      continue;
    }
    const amount = await list.pricing.amountOf(record, variant);
    if (amount === null) outcomes.push(rejected(position, 'TAX_RATE_UNKNOWN'));
    else list.items.push({ ...position, sku: record.sku, amount });
  }

  for (const list of new Set(lists.values())) {
    if (!list) continue;
    outcomes.push(
      ...(await inChunks(list.items, ENTRY_CHUNK, async (chunk) => {
        const { results } = await invoke(
          runtime.handlers,
          priceListEntryUpsert,
          {
            price_list_id: list.id,
            items: chunk.map((item) => ({
              sku: item.sku,
              min_quantity: 1,
              price_amount: item.amount,
            })),
          },
          context,
        );
        return chunk.map((item, position): Outcome => {
          const { index, key } = item;
          const result = results.find((entry) => entry.index === position);
          if (result?.status === 'unchanged') return { index, key, status: 'unchanged' };
          if (result?.status === 'created' || result?.status === 'updated') {
            return { index, key, status: 'applied' };
          }
          return { index, key, status: 'rejected', code: result?.error?.code ?? 'INTERNAL' };
        });
      })),
    );
  }
  return outcomes;
}
