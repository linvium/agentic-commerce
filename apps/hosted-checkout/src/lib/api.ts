import type { HostedConfig } from './config';
import type { PageContext } from './session';
import { shopperIpHeaders } from './shopper-ip';

// Storefront API calls of the page (BR-F30-04: public Storefront operations only), made from the
// server with the managed key, the customer token of the cookie (if any) and the carried context.

export type ApiError = { code: string; message: string; field?: string; details?: unknown };
export type ApiResult<T> =
  { ok: true; data: T } | { ok: false; status: number; errors: ApiError[] };

export type Caller = {
  config: HostedConfig;
  /** The environment's API host (apiUrlFor). */
  apiUrl: string;
  key: string;
  context: PageContext | null;
  /** The shopper's address (shopper-ip.ts), or null when it is not known. */
  shopperIp: string | null;
};

/** What a call answers when the API did not: no connection, no answer in time, not an API answer. */
const UNREACHABLE = {
  ok: false,
  status: 503,
  errors: [{ code: 'SERVICE_UNAVAILABLE', message: '' }],
} satisfies ApiResult<never>;

/** A read is given up sooner than a write, which can wait for the payment provider. */
const READ_TIMEOUT_MS = 15_000;
const WRITE_TIMEOUT_MS = 40_000;

/** Whether the same call can succeed in a moment (§13): the API failed, not the request. */
export const isTemporary = (result: { ok: boolean; status?: number }): boolean =>
  !result.ok && result.status !== undefined && (result.status >= 500 || result.status === 429);

export type Closed = { message: string | null; expectedEnd: string | null };

/** What the merchant says while the store is closed for maintenance (F02 BR-F02-57), else null. */
export function closedStore(result: ApiResult<unknown>): Closed | null {
  const error = result.ok ? undefined : result.errors.find(({ code }) => code === 'MAINTENANCE');
  if (error === undefined) return null;
  const details = (error.details ?? {}) as { message?: unknown; expected_end_at?: unknown };
  const text = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null);
  return { message: text(details.message), expectedEnd: text(details.expected_end_at) };
}

export async function storefront<T>(
  caller: Caller,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  extraHeaders: Record<string, string> = {},
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = {
    authorization: `Bearer ${caller.key}`,
    'x-sdk': 'hosted-checkout/0.1.0',
    ...shopperIpHeaders(caller.shopperIp, caller.config.shopperIpSecret),
    ...extraHeaders,
  };
  const context = caller.context;
  if (context?.customer_token) headers['x-customer-token'] = context.customer_token;
  if (context?.visitor_id) headers['x-visitor-id'] = context.visitor_id;
  if (context?.session_id) headers['x-session-id'] = context.session_id;
  if (context?.consent) headers['x-consent'] = context.consent;
  if (context?.locale) headers['x-locale'] = context.locale;
  if (body !== undefined) headers['content-type'] = 'application/json';
  let response: Response;
  let parsed: Record<string, unknown>;
  try {
    response = await fetch(`${caller.apiUrl}/storefront/api${path}`, {
      method,
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(method === 'GET' ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    parsed = (text === '' ? {} : JSON.parse(text)) as Record<string, unknown>;
  } catch (error) {
    console.error(`Storefront API ${method} ${path.split('?')[0] ?? ''}:`, error);
    return UNREACHABLE;
  }
  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      errors: (parsed['errors'] as ApiError[] | undefined) ?? [
        { code: 'INTERNAL', message: response.statusText },
      ],
    };
  }
  return { ok: true, data: parsed as T };
}
