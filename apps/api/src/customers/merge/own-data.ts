import { db, eq, inArray, schema, sql } from '@commerce/db';
import { environmentOf } from '../../attributes/support.js';
import { emitMembershipChanges, recordChange, recount, type MembershipChanges } from '../groups.js';
import { loadAccountSettings } from '../account-settings.js';
import {
  records,
  repoint,
  touched,
  type CustomerMove,
  type MergeOutcome,
  type MergeRun,
  type MergeWarning,
} from '../privacy/personal-data.js';
import type { ReviewCatalog } from '../review-ports.js';
import { loadReviewSettings } from '../review-settings.js';
import { recompute } from '../review-summary.js';
import { revokeAllWithEvent } from '../shopper-sessions.js';
import { credentialOf, loginOf } from '../shopper-accounts.js';
import { moveWishlistItems } from '../wishlists.js';

// F14 §8.18 (slice F14.9): what F14 itself moves when two customers become one.

const MERGED_REVIEW_NOTE = 'merged duplicate';

/** Votes and reports name the person twice: by id and by the key that allows one per review. */
async function mergeOpinions(move: CustomerMove): Promise<void> {
  const [from, to] = [`cus:${move.sourceId}`, `cus:${move.targetId}`];
  const affected = new Set<string>();
  for (const [table, key] of [
    ['review_vote', 'voter_key'],
    ['review_report', 'reporter_key'],
  ] as const) {
    const [name, column] = [sql.identifier(table), sql.identifier(key)];
    const dropped = await records(sql`
      delete from ${name} s where s.${column} = ${from} and exists (
        select 1 from ${name} t where t.review_id = s.review_id and t.${column} = ${to})
      returning s.review_id::text as id`);
    for (const row of dropped) affected.add(String(row['id']));
    await touched(sql`
      update ${name} set ${column} = ${to}, customer_id = ${move.targetId}::uuid
      where ${column} = ${from}`);
  }
  if (affected.size === 0) return;
  await touched(sql`
    update product_review r set
      helpful_count = (select count(*) from review_vote v
        where v.review_id = r.id and v.value = 'helpful'),
      not_helpful_count = (select count(*) from review_vote v
        where v.review_id = r.id and v.value = 'not_helpful'),
      report_count = (select count(*) from review_report p where p.review_id = r.id)
    where ${inArray(sql`r.id`, [...affected])}`);
}

export async function mergeReviews(
  catalog: ReviewCatalog,
  move: CustomerMove,
  run: MergeRun,
): Promise<MergeOutcome> {
  // Of two reviews of one product the better one stays: published, verified, most recent.
  const duplicates = await records(sql`
    with ranked as (
      select r.id, r.product_id, r.status, row_number() over (
          partition by r.product_id
          order by array_position(array['published', 'pending', 'rejected'], r.status) nulls last,
            r.is_verified_purchase desc, r.created_at desc, r.id) as place
      from product_review r
      where r.customer_id in (${move.sourceId}::uuid, ${move.targetId}::uuid)
        and r.deleted_at is null)
    update product_review r
      set deleted_at = ${run.now.toISOString()}::timestamptz, updated_at = now(),
        moderation_note = ${MERGED_REVIEW_NOTE}, version = r.version + 1
    from ranked d left join product p on p.id = d.product_id
    where r.id = d.id and d.place > 1
    returning r.product_id::text as product_id, d.status as status, p.name as name`);
  const reviews = await repoint('product_review', move);
  await repoint('review_request', move);
  await mergeOpinions(move);
  const published = duplicates.filter((row) => row['status'] === 'published');
  if (published.length > 0) {
    const environmentId = environmentOf(run.context).id;
    const settings = await loadReviewSettings(environmentId);
    for (const row of published) {
      await recompute(run.context, environmentId, String(row['product_id']), {
        catalog,
        priorWeight: settings.bayesian_prior_weight,
        now: run.now,
      });
    }
  }
  return {
    moved: { reviews },
    warnings: duplicates.map((row) => ({
      code: 'duplicate_review',
      count: 1,
      detail: typeof row['name'] === 'string' ? row['name'] : null,
    })),
  };
}

export async function mergeWishlists(move: CustomerMove, run: MergeRun): Promise<MergeOutcome> {
  const lists = await db
    .select()
    .from(schema.wishlist)
    .where(inArray(schema.wishlist.customer_id, [move.sourceId, move.targetId]))
    .orderBy(sql`${schema.wishlist.is_default} desc`, schema.wishlist.created_at)
    .for('update');
  const theirs = lists.filter((list) => list.customer_id === move.sourceId);
  const mine = lists.filter((list) => list.customer_id === move.targetId);
  const main = mine.find((list) => list.is_default);
  const { max_wishlists_per_customer: limit } = await loadAccountSettings(
    environmentOf(run.context).id,
  );
  const names = new Set(mine.map((list) => list.name.toLowerCase()));
  let count = mine.length;
  let moved = 0;
  let dropped = 0;
  for (const list of theirs) {
    if (main && (list.is_default || count >= limit)) {
      const outcome = await moveWishlistItems(list.id, main.id);
      moved += outcome.moved;
      dropped += outcome.dropped;
      continue;
    }
    let name = list.name;
    for (let n = 2; names.has(name.toLowerCase()); n += 1) {
      name = `${list.name.slice(0, 94)} (${String(n)})`;
    }
    names.add(name.toLowerCase());
    count += 1;
    moved += list.item_count;
    await db
      .update(schema.wishlist)
      .set({ customer_id: move.targetId, name, version: list.version + 1 })
      .where(eq(schema.wishlist.id, list.id));
  }
  return {
    moved: { wishlist_items: moved },
    warnings: dropped > 0 ? [{ code: 'wishlist_items_dropped', count: dropped, detail: null }] : [],
  };
}

/** Moves the address book and gives the target the defaults it lacks. */
async function mergeAddresses(move: CustomerMove): Promise<number> {
  // The target's own address when both saved the same one.
  const same = (column: 'default_billing_address_id' | 'default_shipping_address_id') => sql`(
    select coalesce(t.id, s.id) from customer c
      join customer_address s on s.id = c.${sql.identifier(column)}
      left join customer_address t
        on t.customer_id = ${move.targetId}::uuid and t.address_hash = s.address_hash
    where c.id = ${move.sourceId}::uuid)`;
  await touched(sql`
    update customer set
      default_billing_address_id =
        coalesce(default_billing_address_id, ${same('default_billing_address_id')}),
      default_shipping_address_id =
        coalesce(default_shipping_address_id, ${same('default_shipping_address_id')})
    where id = ${move.targetId}::uuid`);
  await touched(sql`
    update customer set default_billing_address_id = null, default_shipping_address_id = null
    where id = ${move.sourceId}::uuid`);
  await touched(sql`
    delete from customer_address s where s.customer_id = ${move.sourceId}::uuid and exists (
      select 1 from customer_address t
      where t.customer_id = ${move.targetId}::uuid and t.address_hash = s.address_hash)`);
  return repoint('customer_address', move);
}

/** Static memberships join; the rule-based ones are computed again after the merge. */
async function mergeGroups(move: CustomerMove, run: MergeRun): Promise<number> {
  const left = await records(sql`
    select m.customer_group_id::text as id, m.source, m.valid_until
    from customer_group_member m where m.customer_id = ${move.sourceId}::uuid`);
  const changes: MembershipChanges = new Map();
  for (const row of left) {
    if (row['source'] === 'rule') continue;
    const groupId = String(row['id']);
    const inserted = await records(sql`
      insert into customer_group_member (environment_id, customer_group_id, customer_id, source,
        valid_until, added_by_type, added_by_id)
      select environment_id, customer_group_id, ${move.targetId}::uuid, 'merge', valid_until,
        ${run.context.principal.actor.type}, ${run.context.principal.actor.id}::uuid
      from customer_group_member
      where customer_id = ${move.sourceId}::uuid and customer_group_id = ${groupId}::uuid
      on conflict (environment_id, customer_group_id, customer_id) do update
        -- The longer of two time-boxed memberships; null never ends.
        set valid_until = case
          when customer_group_member.valid_until is null or excluded.valid_until is null then null
          else greatest(customer_group_member.valid_until, excluded.valid_until) end
      returning (xmax = 0) as is_new`);
    if (inserted[0]?.['is_new'] === true) recordChange(changes, move.targetId, groupId, 'added');
  }
  await touched(sql`delete from customer_group_member where customer_id = ${move.sourceId}::uuid`);
  await recount(left.map((row) => String(row['id'])));
  await emitMembershipChanges(run.context, changes, 'merge');
  return changes.get(move.targetId)?.added.size ?? 0;
}

/** The ways to sign in of the source, unless the target has its own. */
async function mergeSignIn(
  move: CustomerMove,
  run: MergeRun,
): Promise<{ moved: number; warnings: MergeWarning[] }> {
  await revokeAllWithEvent(run.context, move.sourceId, 'merged');
  await touched(sql`delete from customer_token where customer_id = ${move.sourceId}::uuid`);
  const identity = schema.customerIdentity;
  const source = await loginOf(move.sourceId);
  if (!source) return { moved: 0, warnings: [] };
  const identities = await db
    .select()
    .from(identity)
    .where(eq(identity.customer_login_id, source.id));
  const target = await loginOf(move.targetId);
  if (!target) {
    // An account staff created and nobody signed in to: the source's login becomes its own.
    await db
      .update(schema.customerLogin)
      .set({ customer_id: move.targetId, email: move.target.email, version: source.version + 1 })
      .where(eq(schema.customerLogin.id, source.id));
    return { moved: identities.length, warnings: [] };
  }
  const own = await db.select().from(identity).where(eq(identity.customer_login_id, target.id));
  const hasPassword = typeof (await credentialOf(target.id))?.password_hash === 'string';
  const warnings: MergeWarning[] = [];
  let moved = 0;
  for (const row of identities) {
    if (row.provider === 'credential') {
      if (row.password_hash === null) continue;
      if (hasPassword) {
        warnings.push({ code: 'password_dropped', count: 1, detail: null });
        continue;
      }
      await touched(sql`
        delete from customer_identity
        where customer_login_id = ${target.id}::uuid and provider = 'credential'`);
      // Better Auth finds the password by the login id it is stored under.
      await db
        .update(identity)
        .set({ customer_login_id: target.id, provider_subject: target.id })
        .where(eq(identity.id, row.id));
      moved += 1;
      continue;
    }
    if (own.some((entry) => entry.provider_key === row.provider_key)) {
      warnings.push({ code: 'identity_conflict', count: 1, detail: row.provider_key });
      continue;
    }
    await db.update(identity).set({ customer_login_id: target.id }).where(eq(identity.id, row.id));
    moved += 1;
  }
  await db.delete(schema.customerLogin).where(eq(schema.customerLogin.id, source.id));
  return { moved, warnings };
}

export async function mergeProfileData(move: CustomerMove, run: MergeRun): Promise<MergeOutcome> {
  const addresses = await mergeAddresses(move);
  const notes = await repoint('customer_note', move);
  const signIn = await mergeSignIn(move, run);
  const groups = await mergeGroups(move, run);
  const requests = await repoint('gdpr_request', move);
  return {
    moved: { addresses, notes, groups, sign_in_methods: signIn.moved, data_requests: requests },
    warnings: signIn.warnings,
  };
}
