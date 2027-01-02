import {
  CUSTOMER_MERGE_FIELD_VALUES,
  type Customer,
  type CustomerMergeField,
} from '@commerce/contracts';
import { mergeMessages } from './merge-messages';

export type CustomerPair = readonly [Customer, Customer];

/** A guest profile never stays when the other customer has an account (§8.18). */
export const canStay = (customer: Customer, other: Customer) =>
  !customer.is_guest_profile || other.is_guest_profile;

/** §12.3 step 1: the account, else the one with more orders, else the older one. */
export function defaultTarget([a, b]: CustomerPair): Customer {
  if (a.is_guest_profile !== b.is_guest_profile) return a.is_guest_profile ? b : a;
  const orders = a.stats.orders_count - b.stats.orders_count;
  if (orders !== 0) return orders > 0 ? a : b;
  return a.created_at <= b.created_at ? a : b;
}

/** Fields both have, with another value; a field only the source has fills the target by itself. */
export const differingFields = ([a, b]: CustomerPair): CustomerMergeField[] =>
  CUSTOMER_MERGE_FIELD_VALUES.filter(
    (field) =>
      mergeMessages.fields[field] !== undefined &&
      a[field] !== null &&
      b[field] !== null &&
      a[field] !== b[field],
  );
