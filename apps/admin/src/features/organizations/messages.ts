import { defineMessage } from '../../shared/i18n';

export const organizationMessages = {
  switcherLabel: defineMessage({ key: 'org.switcher.label', source: 'Switch organization' }),
  createNew: defineMessage({ key: 'org.switcher.create', source: 'Create organization' }),
  suspendedSuffix: defineMessage({ key: 'org.switcher.suspended', source: '{name} (suspended)' }),
  create: {
    title: defineMessage({ key: 'org.create.title', source: 'Create your organization' }),
    intro: defineMessage({
      key: 'org.create.intro',
      source: 'An organization groups your stores, people and billing.',
    }),
    name: defineMessage({ key: 'org.create.name', source: 'Organization name' }),
    slug: defineMessage({ key: 'org.create.slug', source: 'Address (optional)' }),
    region: defineMessage({ key: 'org.create.region', source: 'Data region' }),
    regionEu: defineMessage({ key: 'org.create.region_eu', source: 'European Union' }),
    regionUs: defineMessage({ key: 'org.create.region_us', source: 'United States' }),
    submit: defineMessage({ key: 'org.create.submit', source: 'Create organization' }),
    submitting: defineMessage({ key: 'org.create.submitting', source: 'Creating…' }),
    failed: defineMessage({
      key: 'org.create.failed',
      source: 'The organization could not be created. {reason}',
    }),
  },
  createStore: {
    details: defineMessage({ key: 'org.create_store.details', source: 'Store details' }),
    detailsHelp: defineMessage({
      key: 'org.create_store.details_help',
      source: 'The name your team sees. Shoppers see the name from the store settings.',
    }),
    name: defineMessage({ key: 'org.create_store.name', source: 'Store name' }),
    nameInvalid: defineMessage({
      key: 'org.create_store.name_invalid',
      source: 'Enter a name with 2 to 80 characters.',
    }),
    slug: defineMessage({ key: 'org.create_store.slug', source: 'Address (optional)' }),
    slugHelp: defineMessage({
      key: 'org.create_store.slug_help',
      source:
        'Part of the dashboard and API addresses. Left empty, it is made from the name. It cannot change later.',
    }),
    slugRefused: defineMessage({
      key: 'org.create_store.slug_refused',
      source: 'This address is taken or not allowed. Use lowercase letters, numbers and dashes.',
    }),
    description: defineMessage({
      key: 'org.create_store.description',
      source: 'Description (optional)',
    }),
    descriptionTooLong: defineMessage({
      key: 'org.create_store.description_too_long',
      source: 'Use at most 500 characters.',
    }),
    environments: defineMessage({ key: 'org.create_store.environments', source: 'Environments' }),
    environmentsHelp: defineMessage({
      key: 'org.create_store.environments_help',
      source:
        'Each environment is a separate copy of the store with its own products, orders and settings.',
    }),
    production: defineMessage({ key: 'org.create_store.production', source: 'Production' }),
    productionHelp: defineMessage({
      key: 'org.create_store.production_help',
      source: 'The store your shoppers use. It is always created, and starts empty.',
    }),
    sandbox: defineMessage({ key: 'org.create_store.sandbox', source: 'Also create a sandbox' }),
    sandboxHelp: defineMessage({
      key: 'org.create_store.sandbox_help',
      source: 'A place to try things without touching the real store.',
    }),
    submit: defineMessage({ key: 'org.create_store.submit', source: 'Create store' }),
    submitting: defineMessage({ key: 'org.create_store.submitting', source: 'Creating…' }),
    preparing: defineMessage({ key: 'org.create_store.preparing', source: 'Preparing' }),
    ready: defineMessage({ key: 'org.create_store.ready', source: 'Ready' }),
    failed: defineMessage({ key: 'org.create_store.failed', source: 'Failed' }),
    preparingHelp: defineMessage({
      key: 'org.create_store.preparing_help',
      source: 'This usually takes less than a minute. You can leave this page, the work continues.',
    }),
    readyHelp: defineMessage({
      key: 'org.create_store.ready_help',
      source: 'Your store is ready. Next, add its channel, languages and products.',
    }),
    failedHelp: defineMessage({
      key: 'org.create_store.failed_help',
      source: 'An environment could not be prepared. The reason is in the log of the API.',
    }),
    open: defineMessage({ key: 'org.create_store.open', source: 'Open store dashboard' }),
  },
  overview: {
    title: defineMessage({ key: 'org.overview.title', source: 'Overview' }),
    noStores: defineMessage({
      key: 'org.overview.no_stores',
      source: 'No stores yet.',
    }),
  },
} as const;
