import type { WebhookDelivery, WebhookEndpointWithStats } from '@commerce/contracts';
import type { MessageDescriptor } from '../../../shared/i18n';
import type { StatusTone } from '../../../shared/ui';
import { webhookMessages as m } from './messages';

export const ENDPOINT_TONE: Record<WebhookEndpointWithStats['status'], StatusTone> = {
  active: 'ok',
  paused: 'warn',
  disabled: 'bad',
};

export const DELIVERY_TONE: Record<WebhookDelivery['status'], StatusTone> = {
  pending: 'neutral',
  in_flight: 'info',
  retrying: 'warn',
  succeeded: 'ok',
  failed: 'bad',
  discarded: 'neutral',
  blocked: 'warn',
};

/** Under these shares of delivered messages the number is shown as a warning or as bad. */
const GOOD_RATE = 0.99;
const POOR_RATE = 0.9;
export const rateClass = (rate: number): string =>
  rate >= GOOD_RATE ? 'text-ok-fg' : rate >= POOR_RATE ? 'text-warn-fg' : 'text-bad-fg';

export function disabledReason(reason: string | null): MessageDescriptor | null {
  return reason !== null && reason in m.disabledReasons
    ? m.disabledReasons[reason as keyof typeof m.disabledReasons]
    : null;
}

export function deliveryError(kind: string | null): MessageDescriptor | null {
  return kind !== null && kind in m.deliveries.errors
    ? m.deliveries.errors[kind as keyof typeof m.deliveries.errors]
    : null;
}

/** A delivery that ended can be sent again; one still waiting cannot. */
export const isFinished = (status: WebhookDelivery['status']): boolean =>
  status === 'succeeded' || status === 'failed' || status === 'discarded';

/** The later of the last success and the last failure. */
export function lastDeliveryAt(endpoint: WebhookEndpointWithStats): string | null {
  const moments = [endpoint.last_success_at, endpoint.last_failure_at].filter(
    (moment) => moment !== null,
  );
  return moments.sort().at(-1) ?? null;
}
