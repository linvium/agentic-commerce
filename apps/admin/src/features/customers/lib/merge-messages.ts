import type {
  CustomerMergeField,
  CustomerMergeMoved,
  CustomerMergeWarningCode,
  DuplicateSignal,
} from '@commerce/contracts';
import { defineMessage, type MessageDescriptor } from '../../../shared/i18n';

const m = (key: string, source: string) => defineMessage({ key: `customers.merge.${key}`, source });

const signals: Record<DuplicateSignal, MessageDescriptor> = {
  similar_email: m('signal.similar_email', 'Similar email'),
  identity_email: m('signal.identity_email', 'Same sign-in email'),
  same_phone: m('signal.same_phone', 'Same phone'),
  same_address: m('signal.same_address', 'Same address'),
  same_name: m('signal.same_name', 'Same name and postal code'),
};

const fields: Partial<Record<CustomerMergeField, MessageDescriptor>> = {
  first_name: m('field.first_name', 'First name'),
  last_name: m('field.last_name', 'Last name'),
  phone: m('field.phone', 'Phone'),
  locale: m('field.locale', 'Language'),
  birth_date: m('field.birth_date', 'Birth date'),
  company_name: m('field.company_name', 'Company'),
  vat_id: m('field.vat_id', 'VAT ID'),
  note: m('field.note', 'Pinned note'),
  external_reference: m('field.external_reference', 'External reference'),
};

const moved: Record<CustomerMergeMoved, MessageDescriptor> = {
  orders: m('moved.orders', '{count, plural, one {# order} other {# orders}}'),
  checkouts: m('moved.checkouts', '{count, plural, one {# checkout} other {# checkouts}}'),
  payments: m('moved.payments', '{count, plural, one {# payment} other {# payments}}'),
  downloads: m('moved.downloads', '{count, plural, one {# download} other {# downloads}}'),
  gift_cards: m('moved.gift_cards', '{count, plural, one {# gift card} other {# gift cards}}'),
  vouchers: m('moved.vouchers', '{count, plural, one {# voucher} other {# vouchers}}'),
  store_credit_entries: m(
    'moved.store_credit_entries',
    '{count, plural, one {# store credit entry} other {# store credit entries}}',
  ),
  loyalty_points: m(
    'moved.loyalty_points',
    '{count, plural, one {# loyalty point} other {# loyalty points}}',
  ),
  referrals: m('moved.referrals', '{count, plural, one {# referral} other {# referrals}}'),
  messages: m('moved.messages', '{count, plural, one {# sent message} other {# sent messages}}'),
  consents: m(
    'moved.consents',
    '{count, plural, one {# marketing consent} other {# marketing consents}}',
  ),
  stock_notifications: m(
    'moved.stock_notifications',
    '{count, plural, one {# back in stock request} other {# back in stock requests}}',
  ),
  searches: m('moved.searches', '{count, plural, one {# search} other {# searches}}'),
  tax_exemptions: m(
    'moved.tax_exemptions',
    '{count, plural, one {# tax exemption} other {# tax exemptions}}',
  ),
  price_lists: m('moved.price_lists', '{count, plural, one {# price list} other {# price lists}}'),
  reviews: m('moved.reviews', '{count, plural, one {# review} other {# reviews}}'),
  wishlist_items: m(
    'moved.wishlist_items',
    '{count, plural, one {# wishlist item} other {# wishlist items}}',
  ),
  addresses: m('moved.addresses', '{count, plural, one {# address} other {# addresses}}'),
  notes: m('moved.notes', '{count, plural, one {# note} other {# notes}}'),
  groups: m('moved.groups', '{count, plural, one {# customer group} other {# customer groups}}'),
  sign_in_methods: m(
    'moved.sign_in_methods',
    '{count, plural, one {# way to sign in} other {# ways to sign in}}',
  ),
  data_requests: m(
    'moved.data_requests',
    '{count, plural, one {# data request} other {# data requests}}',
  ),
};

const warnings: Record<CustomerMergeWarningCode, MessageDescriptor> = {
  duplicate_review: m(
    'warning.duplicate_review',
    'Both reviewed {detail}. Only one of the reviews stays.',
  ),
  identity_conflict: m(
    'warning.identity_conflict',
    'Both sign in with {detail}. Only the sign-in of the profile that stays keeps working.',
  ),
  password_dropped: m(
    'warning.password_dropped',
    'Both have a password. Only the password of the profile that stays keeps working.',
  ),
  wishlist_items_dropped: m(
    'warning.wishlist_items_dropped',
    '{count, plural, one {# wishlist item does} other {# wishlist items do}} not fit and will be lost.',
  ),
  consent_not_moved: m(
    'warning.consent_not_moved',
    '{count, plural, one {# marketing consent was} other {# marketing consents were}} given for another address and will not move.',
  ),
  referral_rejected: m(
    'warning.referral_rejected',
    '{count, plural, one {# referral} other {# referrals}} between these two customers will be rejected.',
  ),
  referral_code_disabled: m(
    'warning.referral_code_disabled',
    'Both have a referral code. The code of the closed profile stops working.',
  ),
  automation_ended: m(
    'warning.automation_ended',
    '{count, plural, one {# automation ends} other {# automations end}} for the closed profile.',
  ),
  tags_dropped: m(
    'warning.tags_dropped',
    '{count, plural, one {# tag does} other {# tags do}} not fit and will be lost.',
  ),
  metadata_dropped: m(
    'warning.metadata_dropped',
    'The metadata of the closed profile does not fit and will be lost.',
  ),
};

/** F14 §12.3 the merge wizard, the card of a customer and the page of possible duplicates. */
export const mergeMessages = {
  signals,
  fields,
  moved,
  warnings,
  action: m('action', 'Merge with…'),
  bulk: m('bulk', 'Merge'),
  review: m('review', 'Review and merge'),
  card: {
    title: m('card.title', 'Possible duplicates'),
    none: m('card.none', 'None found'),
    failed: m('card.failed', 'The duplicates could not be loaded.'),
  },
  page: {
    title: m('page.title', 'Possible duplicates'),
    help: m(
      'page.help',
      'Customers who look like the same person. Check each pair before you merge it.',
    ),
    pair: m('page.pair', 'Customers'),
    why: m('page.why', 'Why'),
    score: m('page.score', 'Match'),
    empty: m('page.empty', 'No likely duplicates'),
    emptyBody: m(
      'page.empty_body',
      'Customers with a similar email, the same phone or the same address appear here.',
    ),
    more: m('page.more', 'Load more'),
  },
  facts: m('facts', '{orders, plural, one {# order} other {# orders}} · customer since {date}'),
  wizard: {
    title: m('wizard.title', 'Merge customers'),
    step: m('wizard.step', 'Step {step} of {total}'),
    pick: m('wizard.pick', 'The other customer'),
    pickPlaceholder: m('wizard.pick_placeholder', 'Search by name, email or phone'),
    pickBody: m('wizard.pick_body', 'Find the other profile of the same person.'),
    target: m('wizard.target', 'Which profile stays?'),
    targetBody: m(
      'wizard.target_body',
      'Everything of the other profile moves to this one, and the other profile is closed.',
    ),
    guestBlocked: m(
      'wizard.guest_blocked',
      'A guest profile cannot stay when the other one has an account.',
    ),
    fields: m('wizard.fields', 'Where the two differ, which value stays?'),
    fieldsBody: m(
      'wizard.fields_body',
      'Empty fields are filled from the other profile. The email stays {email}.',
    ),
    moves: m('wizard.moves', 'What moves to {email}'),
    nothing: m('wizard.nothing', 'The closed profile has nothing to move.'),
    attention: m('wizard.attention', 'Good to know'),
    irreversible: m('wizard.irreversible', 'A merge cannot be undone. {email} is closed for good.'),
    confirm: m('wizard.confirm', 'Type {email} to confirm'),
    back: m('wizard.back', 'Back'),
    next: m('wizard.next', 'Next'),
    merge: m('wizard.merge', 'Merge'),
    merging: m('wizard.merging', 'Merging…'),
    done: m('wizard.done', 'The customers are merged.'),
    failed: m('wizard.failed', 'The customers could not be merged.'),
  },
  refusals: {
    customer_not_editable: m(
      'refusal.customer_not_editable',
      'One of the two was deleted or already merged.',
    ),
    data_request_open: m(
      'refusal.data_request_open',
      'One of the two has an open data request. Finish or cancel it first.',
    ),
    target_is_guest: m(
      'refusal.target_is_guest',
      'An account cannot be merged into a guest profile.',
    ),
  } as Partial<Record<string, MessageDescriptor>>,
};
