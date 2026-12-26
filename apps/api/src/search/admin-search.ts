import {
  ADMIN_SEARCH_TYPES,
  ApiError,
  brandList,
  categoryList,
  collectionList,
  customerGet,
  customerList,
  draftOrderList,
  giftCardGet,
  giftCardList,
  orderGet,
  orderList,
  pageGet,
  pageList,
  productGet,
  productList,
  promotionGet,
  promotionList,
  returnGet,
  returnList,
  variantGet,
  variantList,
  voucherGet,
  voucherList,
  type adminSearchQuery,
  type AdminSearchItem,
  type AdminSearchType,
  type Operation,
} from '@commerce/contracts';
import type { z } from 'zod';
import type { OperationContext, OperationHandler, OperationHandlers } from '../gateway/handlers.js';

// F22.11 `admin_search.query` (§8.12.1). Every module already searches its own list, inside the
// caller's permissions and channels (BR-F22-025), over its own tables. This asks those
// list operations one after the other, in the transaction of the request, so a hit is never stale
// and there is no second copy of the data to keep in step.

type Hit = {
  id: string;
  title: string;
  about?: (string | null | undefined)[];
  status?: string | null;
  amount?: AdminSearchItem['amount'];
  path: string;
  /** What makes a match exact, besides the id. */
  identifiers?: (string | null | undefined)[];
};
type Found = { hits: Hit[]; more: boolean };
type Source = {
  operation: Operation;
  search: (text: string, limit: number) => Promise<Found>;
  byId?: { prefix: string; get: (id: string) => Promise<Hit> };
};

const ORDER_NUMBER = /^#?(\d{1,10})$/;
const PUBLIC_ID = /^([a-z]{2,5})_[A-Za-z0-9]{10,40}$/;

const nameOf = (person: { first_name: string | null; last_name: string | null }) =>
  [person.first_name, person.last_name].filter(Boolean).join(' ');
/** Compares `#1042` with `1042` and `061 123-456` with `061123456`. */
const plain = (text: string) => text.toLowerCase().replaceAll(/[\s#().\-/]/g, '');

export function adminSearchHandler(
  handlers: OperationHandlers,
): OperationHandler<typeof adminSearchQuery> {
  return async ({ q, types, limit_per_type: limit }, context) => {
    const sources = sourcesOf(handlers, context);
    const prefix = PUBLIC_ID.exec(q)?.[1];
    const groups: z.output<typeof adminSearchQuery.output>['groups'] = [];
    for (const type of ADMIN_SEARCH_TYPES) {
      if (types && !types.includes(type)) continue;
      // `#1042` is the number of an order; everything else would only happen to contain it.
      if (type !== 'order' && /^#\d+$/.test(q)) continue;
      const { operation, search, byId } = sources[type];
      if (operation.permissions.some((code) => !context.principal.permissions.has(code))) continue;
      const found =
        prefix === undefined
          ? await search(q, limit)
          : byId?.prefix === prefix
            ? await lookUp(byId.get, q)
            : { hits: [], more: false };
      if (found.hits.length === 0) continue;
      const items = found.hits.map((hit) => itemOf(type, hit, q));
      const exact = items.filter((item) => item.matched === 'identifier');
      groups.push({
        entity_type: type,
        items: [...exact, ...items.filter((item) => item.matched === 'text')],
        has_more: found.more,
      });
    }
    const isExact = (group: (typeof groups)[number]) => group.items[0]?.matched === 'identifier';
    return {
      groups: [...groups.filter(isExact), ...groups.filter((group) => !isExact(group))],
    };
  };
}

async function lookUp(get: (id: string) => Promise<Hit>, id: string): Promise<Found> {
  try {
    return { hits: [await get(id)], more: false };
  } catch (error) {
    // Unknown, or of a channel the caller may not see.
    if (error instanceof ApiError) return { hits: [], more: false };
    throw error;
  }
}

function itemOf(type: AdminSearchType, hit: Hit, q: string): AdminSearchItem {
  const wanted = plain(q);
  const identifiers = [hit.id, ...(hit.identifiers ?? [])];
  return {
    entity_type: type,
    id: hit.id,
    title: hit.title,
    subtitle: hit.about?.filter(Boolean).join(' · ') || null,
    status: hit.status ?? null,
    amount: hit.amount ?? null,
    url_path: hit.path,
    matched: identifiers.some((value) => value && plain(value) === wanted) ? 'identifier' : 'text',
  };
}

function sourcesOf(
  handlers: OperationHandlers,
  context: OperationContext,
): Record<AdminSearchType, Source> {
  const call = async <O extends Operation>(
    operation: O,
    input: Record<string, unknown>,
  ): Promise<z.output<O['output']>> => {
    const handler = handlers.get(operation.name);
    if (!handler) throw new Error(`Operation "${operation.name}" has no handler.`);
    return (await handler(operation.input.parse(input), context)) as z.output<O['output']>;
  };
  type List = Operation & {
    output: z.ZodType<{ items: unknown[]; page_info: { has_next_page: boolean } }>;
  };
  type Row<O extends List> = z.output<O['output']>['items'][number];
  const listed =
    <O extends List>(operation: O, hit: (row: Row<O>) => Hit) =>
    async (text: string, limit: number): Promise<Found> => {
      const page = await call(operation, { search: text, first: limit });
      return { hits: page.items.map(hit), more: page.page_info.has_next_page };
    };

  const searchOrders = listed(orderList, (row) => ({
    id: row.id,
    title: `#${row.number ?? ''}`,
    about: [row.customer.name, row.customer.email],
    status: row.status,
    amount: row.total,
    path: `/orders/${row.id}`,
    identifiers: [row.number, row.customer.email, row.external_reference],
  }));
  const customer = (row: z.output<typeof customerGet.output>): Hit => ({
    id: row.id,
    title: nameOf(row) || row.company_name || row.email,
    about: [row.email, row.phone, nameOf(row) ? row.company_name : null],
    status: row.status,
    path: `/customers/${row.id}`,
    identifiers: [row.email, row.phone, row.external_reference],
  });
  const variant = (row: z.output<typeof variantGet.output>): Hit => ({
    id: row.id,
    title: row.display_name,
    about: [row.sku, row.gtin],
    path: `/products/${row.product_id}/variants/${row.id}`,
    identifiers: [row.sku, row.gtin, row.isbn, row.mpn, row.external_reference],
  });
  const searchVariants = listed(variantList, variant);
  const giftCard = (row: z.output<typeof giftCardList.output>['items'][number]): Hit => ({
    id: row.id,
    title: row.masked_code,
    about: [row.recipient_name, row.recipient_email ?? row.issued_to_email],
    status: row.status,
    amount: { amount: row.current_balance, currency: row.currency },
    path: `/gift-cards/${row.id}`,
    identifiers: [row.code_last4, row.recipient_email, row.issued_to_email],
  });
  const discount =
    (path: string) =>
    (row: { id: string; name: string; status: string }): Hit => ({
      id: row.id,
      title: row.name,
      status: row.status,
      path: `${path}/${row.id}`,
    });
  const page = (row: z.output<typeof pageGet.output>): Hit => ({
    id: row.id,
    title: row.title,
    about: [row.page_type.name, row.path],
    status: row.state,
    path: `/pages/${row.id}`,
  });

  return {
    order: {
      operation: orderList,
      search: async (text, limit) => {
        // `1042` also occurs in phones and other numbers: the order with that number comes first.
        const number = ORDER_NUMBER.exec(text)?.[1];
        if (number === undefined) return searchOrders(text, limit);
        const exact = await searchOrders(`#${number}`, limit);
        if (text.startsWith('#')) return exact;
        const rest = await searchOrders(text, limit);
        const ids = new Set(exact.hits.map((hit) => hit.id));
        const hits = [...exact.hits, ...rest.hits.filter((hit) => !ids.has(hit.id))];
        return { hits: hits.slice(0, limit), more: rest.more || hits.length > limit };
      },
      byId: {
        prefix: 'ord',
        get: async (id) => {
          const row = await call(orderGet, { id });
          return {
            id: row.id,
            title: `#${row.number ?? row.draft_number ?? ''}`,
            about: [row.customer_email],
            status: row.status,
            path: `/orders/${row.id}`,
          };
        },
      },
    },
    customer: {
      operation: customerList,
      search: listed(customerList, customer),
      byId: { prefix: 'cus', get: async (id) => customer(await call(customerGet, { id })) },
    },
    product: {
      operation: productList,
      search: listed(productList, (row) => ({
        id: row.id,
        title: row.name,
        about: [row.default_sku],
        status: row.status,
        path: `/products/${row.id}`,
        identifiers: [row.default_sku, row.external_reference],
      })),
      byId: {
        prefix: 'prd',
        get: async (id) => {
          const row = await call(productGet, { id });
          return { id: row.id, title: row.name, status: row.status, path: `/products/${row.id}` };
        },
      },
    },
    variant: {
      operation: variantList,
      search: async (text, limit) => {
        // Their names repeat the product's, which is a hit of its own: only a code counts here.
        const wanted = plain(text);
        const { hits } = await searchVariants(text, limit);
        return {
          hits: hits.filter((hit) =>
            hit.identifiers?.some((value) => value && plain(value).startsWith(wanted)),
          ),
          more: false,
        };
      },
      byId: { prefix: 'var', get: async (id) => variant(await call(variantGet, { id })) },
    },
    draft_order: {
      operation: draftOrderList,
      search: listed(draftOrderList, (row) => ({
        id: row.id,
        title: row.draft_number ?? '',
        about: [row.customer.name, row.customer.email],
        amount: row.total,
        path: `/draft-orders/${row.id}`,
        identifiers: [row.draft_number, row.customer.email],
      })),
    },
    return: {
      operation: returnList,
      search: listed(returnList, (row) => ({
        id: row.id,
        title: row.number,
        about: [row.order_number ? `#${row.order_number}` : null, row.customer.name],
        status: row.status,
        path: `/returns/${row.id}`,
        identifiers: [row.number, row.customer.email],
      })),
      byId: {
        prefix: 'ret',
        get: async (id) => {
          const row = await call(returnGet, { id });
          return { id: row.id, title: row.number, status: row.status, path: `/returns/${row.id}` };
        },
      },
    },
    gift_card: {
      operation: giftCardList,
      search: listed(giftCardList, giftCard),
      byId: { prefix: 'gc', get: async (id) => giftCard(await call(giftCardGet, { id })) },
    },
    voucher: {
      operation: voucherList,
      search: listed(voucherList, discount('/vouchers')),
      byId: {
        prefix: 'vch',
        get: async (id) => discount('/vouchers')(await call(voucherGet, { id })),
      },
    },
    promotion: {
      operation: promotionList,
      search: listed(promotionList, discount('/promotions')),
      byId: {
        prefix: 'prm',
        get: async (id) => discount('/promotions')(await call(promotionGet, { id })),
      },
    },
    category: {
      operation: categoryList,
      search: listed(categoryList, (row) => ({
        id: row.id,
        title: row.name,
        path: `/categories?item=${row.id}`,
      })),
    },
    collection: {
      operation: collectionList,
      search: listed(collectionList, (row) => ({
        id: row.id,
        title: row.name,
        path: `/collections?q=${encodeURIComponent(row.name)}`,
      })),
    },
    brand: {
      operation: brandList,
      search: listed(brandList, (row) => ({
        id: row.id,
        title: row.name,
        path: `/brands?q=${encodeURIComponent(row.name)}`,
      })),
    },
    page: {
      operation: pageList,
      search: listed(pageList, page),
      byId: { prefix: 'pag', get: async (id) => page(await call(pageGet, { id })) },
    },
  };
}
