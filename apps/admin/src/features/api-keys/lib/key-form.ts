import { ApiRequestError } from '@commerce/api-client';
import type { apiKeyCreate, apiKeyUpdate, ApiKey } from '@commerce/contracts';
import type { z } from 'zod';
import type { MessageDescriptor, MessageParams } from '../../../shared/i18n';
import { inRange } from '../../../shared/settings';
import { apiKeyMessages as m } from './messages';

export type KeyKind = 'secret' | 'publishable' | 'restricted';
export const KEY_KINDS: readonly KeyKind[] = ['restricted', 'publishable', 'secret'];

export const EXPIRY_DAYS = [30, 90, 180, 365] as const;
export const MAX_RATE = 10_000;
const DAY_MS = 86_400_000;

/** What the fields of the create and edit dialogs hold; lists are typed one entry per line. */
export type KeyForm = {
  kind: KeyKind;
  name: string;
  description: string;
  /** `keep` (edit only), `never`, a number of days, or `date` with `expiryDate`. */
  expiry: string;
  expiryDate: string;
  channelIds: readonly string[];
  defaultChannelId: string;
  origins: string;
  ips: string;
  rate: string;
  permissions: readonly string[];
};

export type KeyFormField = keyof KeyForm;
export type Problem = { message: MessageDescriptor; params?: MessageParams };
export type Problems = Partial<Record<KeyFormField, Problem>>;

export function newKeyForm(channelIds: readonly string[]): KeyForm {
  return {
    kind: 'restricted',
    name: '',
    description: '',
    expiry: 'never',
    expiryDate: '',
    // With one channel there is nothing to choose.
    channelIds: channelIds.length === 1 ? channelIds : [],
    defaultChannelId: '',
    origins: '',
    ips: '',
    rate: '',
    permissions: [],
  };
}

export function formOfKey(key: ApiKey): KeyForm {
  return {
    kind: key.kind as KeyKind,
    name: key.name,
    description: key.description ?? '',
    expiry: key.expires_at === null ? 'never' : 'keep',
    expiryDate: '',
    channelIds: key.channel_ids ?? [],
    defaultChannelId: key.default_channel_id ?? '',
    origins: (key.allowed_origins ?? []).join('\n'),
    ips: (key.ip_allowlist ?? []).join('\n'),
    rate: key.server_rate_per_second === null ? '' : String(key.server_rate_per_second),
    permissions: key.permissions ?? [],
  };
}

export const linesOf = (text: string): string[] =>
  text
    .split(/[\n,]/)
    .map((line) => line.trim())
    .filter((line) => line !== '');

const ORIGIN = /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?\/?$/i;

/** What can be refused before asking the server. */
export function checkDetails(form: KeyForm): Problems {
  return {
    ...(form.name.trim() === '' ? { name: { message: m.problems.name } } : {}),
    ...(form.expiry === 'date' && !(new Date(form.expiryDate).getTime() > Date.now())
      ? { expiry: { message: m.problems.expiry } }
      : {}),
  };
}

export function checkAccess(form: KeyForm): Problems {
  if (form.kind === 'publishable') {
    const origins = linesOf(form.origins);
    const wildcard = origins.includes('*');
    return {
      ...(form.channelIds.length === 0 ? { channelIds: { message: m.problems.channels } } : {}),
      ...((wildcard ? origins.length > 1 : origins.some((origin) => !ORIGIN.test(origin)))
        ? { origins: { message: m.problems.origins } }
        : {}),
    };
  }
  return {
    ...(form.kind === 'restricted' && form.permissions.length === 0
      ? { permissions: { message: m.problems.permissions } }
      : {}),
    ...(form.rate.trim() !== '' && !inRange(form.rate, 1, MAX_RATE)
      ? { rate: { message: m.problems.rate } }
      : {}),
  };
}

/** `undefined`: no change, `null`: never. */
function expiresAt(form: KeyForm): string | null | undefined {
  if (form.expiry === 'keep') return undefined;
  if (form.expiry === 'never') return null;
  // A chosen day still works to its end, on the clock of the person who chose it.
  if (form.expiry === 'date') return new Date(`${form.expiryDate}T23:59:59`).toISOString();
  return new Date(Date.now() + Number(form.expiry) * DAY_MS).toISOString();
}

function accessOf(form: KeyForm) {
  if (form.kind === 'publishable') {
    return { channel_ids: [...form.channelIds], allowed_origins: linesOf(form.origins) };
  }
  return {
    ip_allowlist: linesOf(form.ips),
    server_rate_per_second: form.rate.trim() === '' ? null : Number(form.rate),
    ...(form.kind === 'restricted' ? { permissions: [...form.permissions] } : {}),
  };
}

export function createInput(form: KeyForm): z.input<typeof apiKeyCreate.input> {
  const expires = expiresAt(form);
  return {
    kind: form.kind,
    name: form.name.trim(),
    ...(form.description.trim() === '' ? {} : { description: form.description.trim() }),
    ...(expires ? { expires_at: expires } : {}),
    ...(form.kind === 'publishable' && form.defaultChannelId !== ''
      ? { default_channel_id: form.defaultChannelId }
      : {}),
    ...accessOf(form),
  };
}

export function updateInput(key: ApiKey, form: KeyForm): z.input<typeof apiKeyUpdate.input> {
  const expires = expiresAt(form);
  return {
    id: key.id,
    expected_version: key.version,
    name: form.name.trim(),
    description: form.description.trim() || null,
    ...(expires === undefined ? {} : { expires_at: expires }),
    ...(form.kind === 'publishable' ? { default_channel_id: form.defaultChannelId || null } : {}),
    ...accessOf(form),
  };
}

const FIELD_OF: Record<string, [KeyFormField, MessageDescriptor]> = {
  name: ['name', m.problems.name],
  expires_at: ['expiry', m.problems.expiry],
  channel_ids: ['channelIds', m.problems.channels],
  default_channel_id: ['defaultChannelId', m.problems.defaultChannel],
  allowed_origins: ['origins', m.problems.origins],
  ip_allowlist: ['ips', m.problems.ips],
  permissions: ['permissions', m.problems.permissions],
  server_rate_per_second: ['rate', m.problems.rate],
};

/** Why the server refused: at a field when it names one, else for the whole form. */
export function problemOf(
  error: unknown,
  kind: KeyKind,
): { field: KeyFormField | null; problem: Problem } {
  const first = error instanceof ApiRequestError ? error.body?.errors[0] : undefined;
  const details = first?.details;
  if (first?.code === 'UNIQUE')
    return { field: 'name', problem: { message: m.problems.nameTaken } };
  if (first?.code === 'PERMISSION_DENIED') {
    const codes = Array.isArray(details?.['missing_permissions'])
      ? details['missing_permissions'].map(String).join(', ')
      : '';
    return {
      field: null,
      problem:
        kind === 'secret'
          ? { message: m.problems.secretEscalation }
          : { message: m.problems.escalation, params: { codes } },
    };
  }
  if (first?.code === 'PLAN_LIMIT_EXCEEDED') {
    const max = typeof details?.['max'] === 'number' ? details['max'] : 0;
    return { field: null, problem: { message: m.problems.limit, params: { max } } };
  }
  if (first?.code === 'CONFLICT') return { field: null, problem: { message: m.problems.conflict } };
  const known = FIELD_OF[first?.field?.replace(/\[.*$/, '') ?? ''];
  if (known) return { field: known[0], problem: { message: known[1] } };
  return { field: null, problem: { message: m.problems.failed } };
}
