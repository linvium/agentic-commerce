import { db, schema, sql } from '@commerce/db';
import { records, touched, type CustomerMove } from '../customers/privacy/personal-data.js';
import type { AccountRow } from './store-credit.js';

// F14 §8.18, F13 §8.15 (slice F14.9): the store credit of a merged customer. The ledger itself
// moves instead of a closing and an opening entry, so a later refund or cancellation of an order
// still finds the debit it gives back.

/** The later entries of two ledgers joined: the running balance is recomputed in time order. */
async function joinLedgers(source: AccountRow, target: AccountRow): Promise<number> {
  // Keys are unique per account: the same one on both keeps its meaning with the source's id.
  await touched(sql`
    update store_credit_transaction s
      set idempotency_key = s.idempotency_key || ':merged:' || ${source.id}::text
    where s.account_id = ${source.id}::uuid and exists (
      select 1 from store_credit_transaction t
      where t.account_id = ${target.id}::uuid and t.idempotency_key = s.idempotency_key)`);
  const moved = await touched(sql`
    update store_credit_transaction
      set account_id = ${target.id}::uuid, customer_id = ${target.customer_id}::uuid
    where account_id = ${source.id}::uuid`);
  // The balance never went below zero in either ledger, so it does not in the joined one.
  await touched(sql`
    update store_credit_transaction t set balance_after_amount = r.balance
    from (
      select id, sum(amount) over (order by occurred_at, id) as balance
      from store_credit_transaction where account_id = ${target.id}::uuid) r
    where t.id = r.id and t.balance_after_amount <> r.balance`);
  await touched(sql`
    update loyalty_redemption set store_credit_account_id = ${target.id}::uuid
    where store_credit_account_id = ${source.id}::uuid`);
  await touched(sql`
    update store_credit_account t set
      balance_amount = t.balance_amount + s.balance_amount,
      lifetime_credited_amount = t.lifetime_credited_amount + s.lifetime_credited_amount,
      lifetime_debited_amount = t.lifetime_debited_amount + s.lifetime_debited_amount,
      next_expiry_at = (
        select min(lot_expires_at) from store_credit_transaction
        where account_id = t.id and lot_remaining_amount > 0),
      last_activity_at = greatest(t.last_activity_at, s.last_activity_at),
      status = case
        when 'frozen' in (t.status, s.status) then 'frozen'
        when 'active' in (t.status, s.status) then 'active'
        else 'closed' end,
      version = t.version + 1, updated_at = now()
    from store_credit_account s
    where t.id = ${target.id}::uuid and s.id = ${source.id}::uuid`);
  await touched(sql`delete from store_credit_account where id = ${source.id}::uuid`);
  return moved;
}

/** Answers how many ledger entries moved. */
export async function mergeStoreCredit(move: CustomerMove): Promise<number> {
  const accounts = await db
    .select()
    .from(schema.storeCreditAccount)
    .where(
      sql`${schema.storeCreditAccount.customer_id} in (${move.sourceId}::uuid, ${move.targetId}::uuid)`,
    )
    .orderBy(schema.storeCreditAccount.id)
    .for('update');
  let moved = 0;
  for (const source of accounts.filter((account) => account.customer_id === move.sourceId)) {
    const target = accounts.find(
      (account) => account.customer_id === move.targetId && account.currency === source.currency,
    );
    if (target) {
      moved += await joinLedgers(source, target);
      continue;
    }
    await touched(sql`
      update store_credit_account
        set customer_id = ${move.targetId}::uuid, version = version + 1, updated_at = now()
      where id = ${source.id}::uuid`);
    const entries = await records(sql`
      update store_credit_transaction set customer_id = ${move.targetId}::uuid
      where account_id = ${source.id}::uuid returning id`);
    moved += entries.length;
  }
  return moved;
}
