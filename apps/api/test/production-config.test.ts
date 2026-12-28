import 'reflect-metadata';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

// What a hosted API needs beside the features (docs/hosting.md): its own keys and the proxy in
// front of it.

const PRODUCTION = {
  NODE_ENV: 'production',
  DATABASE_URL_APP: 'postgres://app@localhost/app',
  PLATFORM_DOMAIN: 'example.test',
  REDIS_URL: 'redis://localhost:6379',
  BETTER_AUTH_SECRET: 'b'.repeat(32),
  CURSOR_SIGNING_KEY: 'k'.repeat(32),
  PREVIEW_SIGNING_KEY: 'p'.repeat(32),
  API_KEY_PEPPER: 'a'.repeat(32),
  GIFT_CARD_SECRET_KEY: 'g'.repeat(32),
  WEBHOOK_SECRET_KEY: 'w'.repeat(32),
  MESSAGING_TOKEN_KEY: 'm'.repeat(32),
  CHECKOUT_RECOVERY_KEY: 'c'.repeat(32),
  MEDIA_STORAGE: 's3',
  MEDIA_S3_ENDPOINT: 'https://store.example.test',
  MEDIA_S3_BUCKET: 'media',
  MEDIA_S3_ACCESS_KEY_ID: 'id',
  MEDIA_S3_SECRET_ACCESS_KEY: 'secret',
};

describe('keys in production', () => {
  it.each(['WEBHOOK_SECRET_KEY', 'MESSAGING_TOKEN_KEY', 'CHECKOUT_RECOVERY_KEY'])(
    'does not start without %s, whose development value is in the repository',
    (name) => {
      expect(() => loadConfig(PRODUCTION)).not.toThrow();
      expect(() => loadConfig({ ...PRODUCTION, [name]: undefined })).toThrow(name);
      expect(() => loadConfig({ ...PRODUCTION, [name]: 'short' })).toThrow(name);
      expect(() =>
        loadConfig({ DATABASE_URL_APP: PRODUCTION.DATABASE_URL_APP, [name]: undefined }),
      ).not.toThrow();
    },
  );
});

describe('TRUST_PROXY', () => {
  let app: NestFastifyApplication | undefined;
  afterEach(async () => {
    await app?.close();
  });

  async function addressSeenBehind(remoteAddress: string, trustProxy?: string) {
    app = await createApp({
      logLevel: 'silent',
      platformDomain: 'example.test',
      ...(trustProxy !== undefined && { trustProxy }),
    });
    const server = app.getHttpAdapter().getInstance();
    let seen = '';
    server.addHook('onRequest', (request, _reply, done) => {
      seen = request.ip;
      done();
    });
    await app.init();
    await server.ready();
    await server.inject({
      url: '/healthz',
      remoteAddress,
      headers: { 'x-forwarded-for': '203.0.113.9' },
    });
    return seen;
  }

  it('takes the client address from a trusted proxy only', async () => {
    expect(await addressSeenBehind('10.0.0.5')).toBe('10.0.0.5');
    expect(await addressSeenBehind('10.0.0.5', 'uniquelocal')).toBe('203.0.113.9');
    expect(await addressSeenBehind('198.51.100.7', 'uniquelocal')).toBe('198.51.100.7');
  });
});
