import { ApiRequestError } from '@commerce/api-client';
import type {
  WebhookEndpoint,
  webhookEndpointCreate,
  webhookEndpointUpdate,
} from '@commerce/contracts';
import type { z } from 'zod';
import type { MessageDescriptor, MessageParams } from '../../../shared/i18n';
import { inRange } from '../../../shared/settings';
import { webhookMessages as m } from './messages';

export const CONCURRENCY = { min: 1, max: 50 } as const;
export const TIMEOUT_SECONDS = { min: 1, max: 30 } as const;
const MAX_HEADERS = 10;

/** What the fields of the endpoint form hold; lists are typed one entry per line. */
export type EndpointForm = {
  name: string;
  description: string;
  url: string;
  events: readonly string[];
  /** The JSON of a filter by event; no entry: no filter. */
  filters: Readonly<Record<string, string>>;
  mode: 'full' | 'thin';
  fields: string;
  /** `null`: the saved headers stay. */
  headers: string | null;
  strictOrdering: boolean;
  concurrency: string;
  timeout: string;
};

export type EndpointField = keyof EndpointForm;
export type Problem = { message: MessageDescriptor; params?: MessageParams };
export type Problems = Partial<Record<EndpointField | `filters.${string}`, Problem>>;

export const NEW_ENDPOINT: EndpointForm = {
  name: '',
  description: '',
  url: '',
  events: [],
  filters: {},
  mode: 'full',
  fields: '',
  headers: '',
  strictOrdering: false,
  concurrency: '10',
  timeout: '15',
};

export function formOfEndpoint(endpoint: WebhookEndpoint): EndpointForm {
  return {
    name: endpoint.name,
    description: endpoint.description ?? '',
    url: endpoint.target_url,
    events: endpoint.subscriptions.map((subscription) => subscription.event_type),
    filters: Object.fromEntries(
      endpoint.subscriptions.flatMap(({ event_type: event, filter }) =>
        filter ? [[event, JSON.stringify(filter, null, 2)]] : [],
      ),
    ),
    mode: endpoint.payload_mode,
    fields: (endpoint.fields ?? []).join('\n'),
    headers: endpoint.custom_header_names ? null : '',
    strictOrdering: endpoint.strict_ordering,
    concurrency: String(endpoint.max_concurrency),
    timeout: String(endpoint.timeout_ms / 1000),
  };
}

const linesOf = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

function filterOf(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** `Name: value` lines as an object, or null when a line is not one. */
function headersOf(text: string): Record<string, string> | null {
  const entries = linesOf(text).map((line) => /^([A-Za-z0-9-]{1,64}):\s*(.+)$/.exec(line));
  if (entries.length > MAX_HEADERS) return null;
  const headers: Record<string, string> = {};
  for (const entry of entries) {
    if (!entry) return null;
    headers[entry[1] as string] = entry[2] as string;
  }
  return headers;
}

/** What can be refused before asking the server. */
export function checkEndpoint(form: EndpointForm, kind: 'async' | 'sync' = 'async'): Problems {
  const problems: Problems = {};
  if (form.name.trim() === '') problems.name = { message: m.problems.name };
  if (!URL.canParse(form.url.trim())) problems.url = { message: m.problems.not_a_url };
  if (kind === 'async') {
    if (form.events.length === 0) problems.events = { message: m.problems.events };
    for (const [event, text] of Object.entries(form.filters)) {
      if (filterOf(text) === null) problems[`filters.${event}`] = { message: m.problems.filter };
    }
  }
  if (form.headers !== null && headersOf(form.headers) === null) {
    problems.headers = { message: m.problems.headers };
  }
  // These two show their range themselves.
  if (!inRange(form.concurrency, CONCURRENCY.min, CONCURRENCY.max)) {
    problems.concurrency = { message: m.problems.failed };
  }
  if (!inRange(form.timeout, TIMEOUT_SECONDS.min, TIMEOUT_SECONDS.max)) {
    problems.timeout = { message: m.problems.failed };
  }
  return problems;
}

const subscriptionsOf = (form: EndpointForm) =>
  form.events.map((event) => {
    const text = form.filters[event];
    return { event_type: event, ...(text === undefined ? {} : { filter: filterOf(text) }) };
  });

const sharedInput = (form: EndpointForm) => ({
  name: form.name.trim(),
  target_url: form.url.trim(),
  payload_mode: form.mode,
  strict_ordering: form.strictOrdering,
  max_concurrency: Number(form.concurrency),
  timeout_ms: Number(form.timeout) * 1000,
  ...(form.headers === null ? {} : { custom_headers: headersOf(form.headers) }),
});

export function createInput(form: EndpointForm): z.input<typeof webhookEndpointCreate.input> {
  const fields = linesOf(form.fields);
  return {
    ...sharedInput(form),
    subscriptions: subscriptionsOf(form),
    ...(form.description.trim() === '' ? {} : { description: form.description.trim() }),
    ...(fields.length === 0 ? {} : { fields }),
  };
}

export function updateInput(
  endpoint: WebhookEndpoint,
  form: EndpointForm,
): z.input<typeof webhookEndpointUpdate.input> {
  const fields = linesOf(form.fields);
  return {
    id: endpoint.id,
    expected_version: endpoint.version,
    ...sharedInput(form),
    description: form.description.trim() || null,
    fields: fields.length === 0 ? null : fields,
    // What a sync endpoint is called for belongs to its app.
    ...(endpoint.kind === 'sync' ? {} : { subscriptions: subscriptionsOf(form) }),
  };
}

const URL_PROBLEMS = ['not_a_url', 'scheme', 'blocked_host', 'too_long'] as const;

/** Why the server refused: at a field when it names one, else `null` and the text for the form. */
export function problemOf(
  error: unknown,
  form: EndpointForm,
): { problems: Problems; refusal: Problem | null } {
  const first = error instanceof ApiRequestError ? error.body?.errors[0] : undefined;
  const details = first?.details;
  const at = (problems: Problems) => ({ problems, refusal: null });
  const whole = (message: MessageDescriptor, params?: MessageParams) => ({
    problems: {},
    refusal: params ? { message, params } : { message },
  });
  const field = first?.field ?? '';
  if (first?.code === 'PERMISSION_DENIED' && Array.isArray(details?.['missing_permissions'])) {
    const codes = details['missing_permissions'].map(String).join(', ');
    return at({ events: { message: m.problems.permission, params: { codes } } });
  }
  if (first?.code === 'PLAN_LIMIT_EXCEEDED') {
    return whole(m.problems.limit, {
      max: typeof details?.['max'] === 'number' ? details['max'] : 0,
    });
  }
  if (first?.code === 'CONFLICT') return whole(m.problems.conflict);
  if (field === 'target_url') {
    const reason = URL_PROBLEMS.find((known) => known === details?.['reason']);
    return at({ url: { message: m.problems[reason ?? 'not_a_url'] } });
  }
  if (field.startsWith('custom_headers')) return at({ headers: { message: m.problems.headers } });
  if (field.startsWith('fields')) return at({ fields: { message: m.problems.fields } });
  const subscription = /^subscriptions\[(\d+)\]\.filter/.exec(field);
  const event = subscription ? form.events[Number(subscription[1])] : undefined;
  if (event !== undefined) return at({ [`filters.${event}`]: { message: m.problems.filter } });
  return whole(m.problems.failed);
}
