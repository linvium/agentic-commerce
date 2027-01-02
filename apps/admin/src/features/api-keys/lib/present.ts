import type { ApiKey } from '@commerce/contracts';
import type { MessageDescriptor, Translate } from '../../../shared/i18n';
import type { StatusTone } from '../../../shared/ui';
import { apiKeyMessages as m } from './messages';

export const KEY_STATUS: Record<ApiKey['status'], { label: MessageDescriptor; tone: StatusTone }> =
  {
    active: { label: m.statuses.active, tone: 'ok' },
    rolling_expiry: { label: m.statuses.rolling_expiry, tone: 'warn' },
    expired: { label: m.statuses.expired, tone: 'neutral' },
    revoked: { label: m.statuses.revoked, tone: 'neutral' },
  };

export const kindLabel = (key: ApiKey): MessageDescriptor =>
  key.kind === 'org_secret' ? m.kinds.secret : m.kinds[key.kind];

/** A publishable key in full; of a secret only what tells it from the others. */
export const tokenOf = (key: ApiKey): string =>
  key.token ?? `${key.token_prefix}…${key.token_hint}`;

export function accessLabel(t: Translate, key: ApiKey): string {
  if (key.kind === 'publishable') return t(m.access.storefront);
  if (key.kind === 'restricted') {
    return t(m.access.permissions, { count: key.permissions?.length ?? 0 });
  }
  return t(m.access.all);
}

/** The person when it is known, else what kind of caller made the key. */
export function creatorLabel(t: Translate, { created_by: by }: ApiKey): string {
  if (by === null) return '';
  if (by.name !== null) return by.name;
  return t(
    by.type === 'user' || by.type === 'api_key' ? m.actorTypes[by.type] : m.actorTypes.other,
  );
}

export const isLive = (key: ApiKey): boolean =>
  key.status === 'active' || key.status === 'rolling_expiry';
