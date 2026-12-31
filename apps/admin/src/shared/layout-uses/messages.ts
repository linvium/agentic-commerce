import { defineMessage } from '../i18n';

const m = (key: string, source: string) => defineMessage({ key: `content.layouts.${key}`, source });

/** What a layout is for (F27 §12.2), in the layouts list and wherever a layout is named. */
export const layoutTargetMessages = {
  home: m('target.home', 'Home page'),
  custom: m('target.custom', '{template}: {placement}'),
  all: {
    product: m('target.all.product', 'All products'),
    category: m('target.all.category', 'All categories'),
    collection: m('target.all.collection', 'All collections'),
    brand: m('target.all.brand', 'All brands'),
    page: m('target.all.page', 'All pages'),
  },
  group: {
    product: m('target.group.product', 'Products of type {name}'),
    page: m('target.group.page', 'Pages of type {name}'),
  },
  one: {
    product: m('target.one.product', 'Product {name}'),
    category: m('target.one.category', 'Category {name}'),
    collection: m('target.one.collection', 'Collection {name}'),
    brand: m('target.one.brand', 'Brand {name}'),
    page: m('target.one.page', 'Page {name}'),
  },
};

export const layoutUsesMessages = {
  title: m('uses.title', 'Used in the shop'),
  count: m('uses.count', '{count, plural, one {# layout} other {# layouts}}'),
  warning: m(
    'uses.warning',
    '{count, plural, one {A shop layout uses} other {# shop layouts use}} what you are deleting. The shop leaves it out from then on:',
  ),
  more: m('uses.more', 'and {count, plural, one {# more} other {# more}}'),
  name: m('uses.name', '{layout} ({shop})'),
  draftOnly: m('uses.draft_only', 'Draft only'),
  failed: m('uses.failed', 'We could not check whether the shop layouts use it.'),
};
