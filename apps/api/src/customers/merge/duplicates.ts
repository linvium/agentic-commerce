import {
  resolveList,
  type Customer,
  type DuplicateSignal,
  type customerDuplicates,
  type customerDuplicatesReport,
} from '@commerce/contracts';
import { db, inArray, schema, sql, type SQL } from '@commerce/db';
import { environmentOf } from '../../attributes/support.js';
import type { OperationHandler } from '../../gateway/handlers.js';
import { buildPage, keysetWhere, orderBy, type SortColumns } from '../../lists/index.js';
import { findCustomer } from '../lookup.js';
import { cus, presentCustomers } from '../present.js';

// F14 §8.8 (slice F14.9): customers who look like one person. Each signal gives a customer a key;
// two customers with the same key match, and the matched signals make the score.

const WEIGHTS: Record<DuplicateSignal, number> = {
  similar_email: 0.9,
  identity_email: 0.8,
  same_phone: 0.7,
  same_address: 0.6,
  same_name: 0.5,
};
const MIN_SCORE = 0.6;
const MAX_MATCHES = 20;
const MAX_PAIRS = 1000;
/** A phone or an address more customers share is a placeholder, not a person. */
const MAX_SHARED_BY = 20;

/** `email_similarity_key` of §8.8. */
const emailKey = (email: SQL) => sql`(
  with parts as (select
    split_part(split_part(lower(${email}::text), '@', 1), '+', 1) as local,
    split_part(lower(${email}::text), '@', 2) as domain)
  select case when domain in ('gmail.com', 'googlemail.com')
    then replace(local, '.', '') || '@gmail.com' else local || '@' || domain end from parts)`;

/** `signal, key, customer_id` of every customer that can be merged. */
const KEYS = sql`
  live as materialized (
    select id, email, phone, default_shipping_address_id,
      nullif(btrim(lower(coalesce(first_name, '') || ' ' || coalesce(last_name, ''))), '') as name
    from customer where status in ('active', 'disabled')),
  keys as materialized (
    select 'similar_email' as signal, ${emailKey(sql`c.email`)} as key, c.id as customer_id
      from live c
    union all
    select 'same_phone', c.phone, c.id from live c where c.phone is not null
    union all
    select 'same_address', a.address_hash, a.customer_id
      from customer_address a join live c on c.id = a.customer_id
    union all
    select 'same_name', c.name || '|' || a.postal_code, c.id
      from live c join customer_address a on a.id = c.default_shipping_address_id
      where c.name is not null and a.postal_code is not null)`;

/** Pairs (the smaller id first) of customers a linked sign-in connects by email. */
const IDENTITY_PAIRS = sql`
  select least(c.id, l.customer_id) as a, greatest(c.id, l.customer_id) as b,
    'identity_email' as signal
  from customer_identity i
    join customer_login l on l.id = i.customer_login_id
    join live o on o.id = l.customer_id
    join live c on c.email = i.email and c.id <> l.customer_id
  where i.provider <> 'credential'`;

const WEIGHT = sql`case signal ${sql.join(
  Object.entries(WEIGHTS).map(
    ([signal, weight]) => sql`when ${signal} then ${String(weight)}::numeric`,
  ),
  sql` `,
)} end`;

/** `a, b, signals, score` of the matched pairs. */
const scored = (pairs: SQL) => sql`
  scored as (
    select a, b, array_agg(signal order by ${WEIGHT} desc) as signals,
      round(1 - exp(sum(ln(1 - ${WEIGHT}))), 2) as score
    from (${pairs} union ${IDENTITY_PAIRS}) matched
    group by a, b)`;

type Found = { a: string; b: string; signals: DuplicateSignal[]; score: string };

async function customersById(ids: readonly string[]): Promise<Map<string, Customer>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select()
    .from(schema.customer)
    .where(inArray(schema.customer.id, [...new Set(ids)]));
  const presented = await presentCustomers(rows);
  return new Map(presented.map((customer) => [customer.id, customer]));
}

export function duplicateHandlers() {
  return {
    duplicates: (async (input, context) => {
      const customer = await findCustomer(environmentOf(context).id, input.id, { field: 'id' });
      const pairs = sql`
        select least(mine.customer_id, other.customer_id) as a,
          greatest(mine.customer_id, other.customer_id) as b, mine.signal
        from keys mine join keys other
          on other.signal = mine.signal and other.key = mine.key
            and other.customer_id <> mine.customer_id
        where mine.customer_id = ${customer.id}::uuid`;
      const found = await db.execute<Found>(sql`
        with ${KEYS}, ${scored(pairs)}
        select a, b, signals, score::text from scored
        where ${customer.id}::uuid in (a, b) and score >= ${MIN_SCORE}
        order by score desc, a, b limit ${MAX_MATCHES}`);
      const others = found.rows.map((row) => (row.a === customer.id ? row.b : row.a));
      const byId = await customersById(others);
      return {
        items: found.rows.flatMap((row, index) => {
          const other = byId.get(cus(others[index] as string));
          return other ? [{ customer: other, score: Number(row.score), signals: row.signals }] : [];
        }),
      };
    }) satisfies OperationHandler<typeof customerDuplicates>,

    report: (async (input, context) => {
      const list = resolveList(input, {
        sortable: ['score'],
        defaultSort: [{ field: 'score', direction: 'desc' }],
      });
      const minScore = input.min_score ?? MIN_SCORE;
      const cursorQuery = { op: 'customer.duplicates_report', filter: [minScore], sort: list.sort };
      const after = list.after ? context.cursors.verify(list.after, cursorQuery) : undefined;
      const columns: SortColumns = { id: sql`id`, score: sql`score` };
      const pairs = sql`
        select x.customer_id as a, y.customer_id as b, x.signal
        from common x join common y
          on y.signal = x.signal and y.key = x.key and x.customer_id < y.customer_id`;
      const found = await db.execute<Found & { id: string }>(sql`
        with ${KEYS},
        common as materialized (
          select * from (
            select k.*, count(*) over (partition by signal, key) as shared_by from keys k) k
          where shared_by between 2 and ${MAX_SHARED_BY}),
        ${scored(pairs)},
        top as (
          select a || ':' || b as id, a, b, signals, score from scored
          where score >= ${minScore} order by score desc, 1 limit ${MAX_PAIRS})
        select id, a, b, signals, score::text from top
        where ${after ? keysetWhere(list.sort, after, columns) : sql`true`}
        order by ${orderBy(list.sort, columns)} limit ${list.first + 1}`);
      const page = buildPage(found.rows, list, cursorQuery, context.cursors);
      const byId = await customersById(page.items.flatMap((row) => [row.a, row.b]));
      return {
        items: page.items.flatMap((row) => {
          const [a, b] = [byId.get(cus(row.a)), byId.get(cus(row.b))];
          if (!a || !b) return [];
          return [
            {
              customers: [a, b] as [Customer, Customer],
              score: Number(row.score),
              signals: row.signals,
            },
          ];
        }),
        page_info: page.page_info,
      };
    }) satisfies OperationHandler<typeof customerDuplicatesReport>,
  };
}
