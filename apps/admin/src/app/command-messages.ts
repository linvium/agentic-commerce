import type { AdminSearchType } from '@commerce/contracts';
import { defineMessage, type MessageDescriptor } from '../shared/i18n';

export const commandMessages = {
  placeholder: defineMessage({
    key: 'shell.palette.placeholder',
    source: 'Search or type a command…',
  }),
  recent: defineMessage({ key: 'shell.palette.recent', source: 'Recent' }),
  suggested: defineMessage({ key: 'shell.palette.suggested', source: 'Suggested' }),
  pages: defineMessage({ key: 'shell.palette.pages', source: 'Pages' }),
  actions: defineMessage({ key: 'shell.palette.actions', source: 'Actions' }),
  modeHint: defineMessage({
    key: 'shell.palette.mode_hint',
    source: '{actions} actions · {pages} go to a page',
    description: 'The two prefixes of the palette: > and /',
  }),
  noResults: defineMessage({
    key: 'shell.palette.no_results',
    source: 'No results for “{query}”',
  }),
  searching: defineMessage({ key: 'shell.palette.searching', source: 'Searching…' }),
  exact: defineMessage({
    key: 'shell.palette.exact',
    source: 'Exact',
    description: 'Marks a result whose number, code, email, phone or id is what was typed',
  }),
  searchIn: defineMessage({ key: 'shell.palette.search_in', source: 'Search in {place}' }),
  footerKeys: defineMessage({
    key: 'shell.palette.footer_keys',
    source: '{open} open · {newTab} open in a new tab · {cycle} next group',
  }),
  keyOpen: defineMessage({ key: 'shell.palette.key_open', source: 'Enter' }),
  keyCycle: defineMessage({ key: 'shell.palette.key_cycle', source: 'Tab' }),
  actionCreateChannel: defineMessage({
    key: 'shell.palette.action.create_channel',
    source: 'Create channel',
  }),
  actionNotificationSettings: defineMessage({
    key: 'shell.palette.action.notification_settings',
    source: 'Notification preferences',
  }),
  actionOrganization: defineMessage({
    key: 'shell.palette.action.organization',
    source: 'Open the organization dashboard',
  }),
  actionThemeDark: defineMessage({
    key: 'shell.palette.action.theme_dark',
    source: 'Switch to the dark theme',
  }),
  actionThemeLight: defineMessage({
    key: 'shell.palette.action.theme_light',
    source: 'Switch to the light theme',
  }),
  actionAllChannels: defineMessage({
    key: 'shell.palette.action.all_channels',
    source: 'Show all channels',
  }),
  actionFilterChannel: defineMessage({
    key: 'shell.palette.action.filter_channel',
    source: 'Filter to channel {name}',
  }),
} as const;

/** The headings of the results, by what was found. */
export const foundMessages = {
  order: defineMessage({ key: 'shell.palette.found.order', source: 'Orders' }),
  customer: defineMessage({ key: 'shell.palette.found.customer', source: 'Customers' }),
  product: defineMessage({ key: 'shell.palette.found.product', source: 'Products' }),
  variant: defineMessage({ key: 'shell.palette.found.variant', source: 'Variants' }),
  draft_order: defineMessage({ key: 'shell.palette.found.draft_order', source: 'Draft orders' }),
  return: defineMessage({ key: 'shell.palette.found.return', source: 'Returns' }),
  gift_card: defineMessage({ key: 'shell.palette.found.gift_card', source: 'Gift cards' }),
  voucher: defineMessage({ key: 'shell.palette.found.voucher', source: 'Voucher codes' }),
  promotion: defineMessage({ key: 'shell.palette.found.promotion', source: 'Promotions' }),
  category: defineMessage({ key: 'shell.palette.found.category', source: 'Categories' }),
  collection: defineMessage({ key: 'shell.palette.found.collection', source: 'Collections' }),
  brand: defineMessage({ key: 'shell.palette.found.brand', source: 'Brands' }),
  page: defineMessage({ key: 'shell.palette.found.page', source: 'Content pages' }),
} as const satisfies Record<AdminSearchType, MessageDescriptor>;
