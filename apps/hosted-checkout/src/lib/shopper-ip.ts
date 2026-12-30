import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';

// The shopper's address for the API's per-IP limits (F04 BR-F04-10c). This service calls with a
// publishable key, so it signs the address with the secret it shares with the API.

/**
 * The client address of a request. Each proxy appends the address it saw, so the entry `hops` from
 * the right was written by a proxy of ours; anything to its left came from the client.
 */
export function shopperIpFrom(forwardedFor: string | null, hops: number): string | null {
  const entries = (forwardedFor ?? '').split(',').map((entry) => entry.trim());
  const entry = entries[Math.max(entries.length - hops, 0)] ?? '';
  return isIP(entry) === 0 ? null : entry;
}

export function shopperIpHeaders(ip: string | null, secret: string | null): Record<string, string> {
  if (ip === null || secret === null) return {};
  return {
    'x-shopper-ip': ip,
    'x-shopper-ip-signature': createHmac('sha256', secret).update(ip).digest('hex'),
  };
}
