import { randomUUID } from 'node:crypto';
import { headers } from 'next/headers';
import { storefront, type Caller } from './api';
import { apiUrlFor, keyFor, readConfig } from './config';
import { callFailed, type Call } from './payment';
import { shopperIpFrom } from './shopper-ip';

/** What every call starts from: the environment's managed key and the shopper's address. */
export async function keyCaller(environment: string): Promise<Caller | null> {
  const config = readConfig();
  const key = keyFor(config, environment);
  if (key === null) return null;
  return {
    config,
    apiUrl: apiUrlFor(config, environment),
    key,
    context: null,
    shopperIp: shopperIpFrom((await headers()).get('x-forwarded-for'), config.proxyHops),
  };
}

/** Storefront calls that throw CallFailed with the first error code. */
export function callWith(caller: Caller): Call {
  return async <T>(method: 'GET' | 'POST' | 'PATCH' | 'PUT', path: string, body: unknown) => {
    const result = await storefront<T>(caller, method, path, body);
    if (!result.ok) throw callFailed(result);
    return result.data;
  };
}

export const VISITOR_COOKIE = 'hco_vid';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The visitor id of the host cookie (F19 `X-Visitor-Id`), a new one when absent. */
export function visitorOf(cookie: string | undefined): { id: string; fresh: boolean } {
  return cookie !== undefined && UUID.test(cookie)
    ? { id: cookie, fresh: false }
    : { id: randomUUID(), fresh: true };
}
