import { createHmac } from 'node:crypto';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST as redeemHandoff } from '../src/app/api/handoff/route';
import { readConfig } from '../src/lib/config';
import { shopperIpFrom, shopperIpHeaders } from '../src/lib/shopper-ip';

// F04 BR-F04-10c: the API counts each shopper of the checkout by their own address.

const SECRET = 's'.repeat(32);

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers({ 'x-forwarded-for': '192.0.2.1, 203.0.113.9' })),
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('the shopper address', () => {
  it('is what the trusted proxy wrote, never what the client sent', () => {
    expect(shopperIpFrom('192.0.2.1, 203.0.113.9', 1)).toBe('203.0.113.9');
    expect(shopperIpFrom('192.0.2.1, 203.0.113.9, 10.0.0.1', 2)).toBe('203.0.113.9');
    expect(shopperIpFrom('2001:db8::7', 1)).toBe('2001:db8::7');
    expect(shopperIpFrom('2001:db8::7', 3)).toBe('2001:db8::7');
    for (const none of [null, '', 'unknown', '203.0.113.9, ']) {
      expect(shopperIpFrom(none, 1)).toBeNull();
    }
  });

  it('is not sent without the secret', () => {
    expect(shopperIpHeaders('203.0.113.9', null)).toEqual({});
    expect(shopperIpHeaders(null, SECRET)).toEqual({});
  });

  it('goes signed with a call of the page', async () => {
    vi.stubEnv('HOSTED_CHECKOUT_KEYS', '{"env_1":"pk_1"}');
    vi.stubEnv('SHOPPER_IP_SECRET', SECRET);
    const api = vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}', { status: 400 })));
    vi.stubGlobal('fetch', api);
    await redeemHandoff(
      new NextRequest('https://pay.test/api/handoff', {
        method: 'POST',
        body: JSON.stringify({ environment: 'env_1', checkout_id: 'chk_1', token: 't' }),
      }),
    );
    expect(api.mock.calls[0]?.[1]?.headers).toMatchObject({
      authorization: 'Bearer pk_1',
      'x-shopper-ip': '203.0.113.9',
      'x-shopper-ip-signature': createHmac('sha256', SECRET).update('203.0.113.9').digest('hex'),
    });
  });

  it('trusts one proxy unless told otherwise', () => {
    expect(readConfig({ NODE_ENV: 'test' }).proxyHops).toBe(1);
    expect(readConfig({ NODE_ENV: 'test', HOSTED_CHECKOUT_PROXY_HOPS: '2' }).proxyHops).toBe(2);
  });
});
