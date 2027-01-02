import { sql } from '@commerce/db';

/**
 * The customers merged into one, also through another (F14 §8.18). They keep their profile row and
 * their events, so its timeline, export and erasure cover them too. Found by the `merged_from`
 * events of the survivor, which are indexed by customer.
 */
export const mergedSourcesOf = (customerId: string) => sql`(
  with recursive merged as (
    select related_customer_id as id from customer_event
      where customer_id = ${customerId}::uuid and type = 'merged_from'
    union
    select e.related_customer_id from customer_event e
      join merged m on e.customer_id = m.id
      where e.type = 'merged_from')
  select id from merged where id is not null)`;
