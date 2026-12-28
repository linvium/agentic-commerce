import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { CreateBucketCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { closeDatabase, configureDatabase, db, newId, runInScope, schema } from '@commerce/db';
import { startTestDatabase, type TestDatabase } from '@commerce/db/testing';
import { ensureEventPartitions, seedEventTypes } from '@commerce/events';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import sharp from 'sharp';
import { GenericContainer, Wait, type StartedTestContainer } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateToken, hashToken } from '../src/api-keys/token.js';
import { createApp } from '../src/app.js';
import { DEVELOPMENT_API_KEY_PEPPER, loadConfig } from '../src/config.js';
import type { EnvironmentResolver, ResolvedEnvironment } from '../src/gateway/ports.js';
import { provisionMedia } from '../src/media/provisioning.js';
import { S3MediaStorage, type S3MediaStorageOptions } from '../src/media/storage.s3.js';

// F09 object storage: the S3 adapter against a real S3 server that checks signatures.

const credentials = { accessKeyId: 'test', secretAccessKey: 'test-secret' };
let container: StartedTestContainer;
let options: S3MediaStorageOptions;
let client: S3Client;

beforeAll(async () => {
  container = await new GenericContainer('chrislusf/seaweedfs:4.05')
    .withCommand([
      'server',
      '-s3',
      '-dir=/data',
      '-ip.bind=0.0.0.0',
      '-master.volumePreallocate=false',
      '-master.volumeSizeLimitMB=64',
    ])
    .withEnvironment({
      AWS_ACCESS_KEY_ID: credentials.accessKeyId,
      AWS_SECRET_ACCESS_KEY: credentials.secretAccessKey,
    })
    .withExposedPorts(8333)
    .withWaitStrategy(Wait.forLogMessage('Start Seaweed S3 API Server'))
    .start();
  options = {
    endpoint: `http://${container.getHost()}:${String(container.getMappedPort(8333))}`,
    region: 'auto',
    bucket: 'media',
    ...credentials,
  };
  client = new S3Client({ ...options, credentials, forcePathStyle: true });
  await client.send(new CreateBucketCommand({ Bucket: options.bucket }));
});
afterAll(async () => {
  client.destroy();
  await container.stop();
});

const bytes = (text: string) => new TextEncoder().encode(text);
const sha = (body: Uint8Array) => createHash('sha256').update(body).digest('hex');
const put = (url: string, body: Uint8Array, headers: Record<string, string> = {}) =>
  fetch(url, { method: 'PUT', body: Buffer.from(body), headers });

describe('S3MediaStorage', () => {
  it('stores, reads, checks, copies and deletes an object', async () => {
    const storage = new S3MediaStorage(options);
    const body = bytes('original bytes');
    const key = 'env/a/čaša & šolja+1.png';
    await storage.put(key, body, 'image/png');
    expect(await storage.stat(key)).toEqual({ bytes: 14, sha256: sha(body) });
    await storage.copy(key, 'env/b/copy.png');
    await storage.delete(key);
    expect(await storage.get(key)).toBeNull();
    expect(await storage.stat(key)).toBeNull();
    expect(Buffer.from((await storage.get('env/b/copy.png')) ?? [])).toEqual(Buffer.from(body));
    await expect(storage.copy('env/missing', 'env/c')).rejects.toThrow();
    await expect(storage.delete('env/missing')).resolves.toBeUndefined();
  });

  it('takes exactly the declared size and type at a pre-signed URL (BR-F09-33)', async () => {
    const storage = new S3MediaStorage(options);
    const input = { bytes: 5, contentType: 'image/png', ttlSeconds: 60 };
    const { url } = await storage.presignPut('env/a/direct.png', input);
    const type = { 'Content-Type': 'image/png' };
    expect((await put(url, bytes('longer than declared'), type)).status).toBe(403);
    expect((await put(url, bytes('hello'), { 'Content-Type': 'text/html' })).status).toBe(403);
    expect(await storage.get('env/a/direct.png')).toBeNull();
    expect((await put(url, bytes('hello'), type)).status).toBe(200);
    expect(await storage.stat('env/a/direct.png')).toEqual({
      bytes: 5,
      sha256: sha(bytes('hello')),
    });
  });

  it('joins the parts of a multipart upload by their ETags and forgets an aborted one', async () => {
    const storage = new S3MediaStorage(options);
    const key = 'env/a/big.bin';
    const id = await storage.createMultipart(key, 'application/octet-stream');
    const first = new Uint8Array(5 * 1024 * 1024).fill(7);
    const parts: { n: number; etag: string }[] = [];
    for (const [n, body] of [
      [2, bytes('tail')],
      [1, first],
    ] as const) {
      const response = await put((await storage.presignPart(key, id, n, 60)).url, body);
      expect(response.status).toBe(200);
      parts.push({ n, etag: response.headers.get('etag') ?? '' });
    }
    await storage.completeMultipart(key, id, parts);
    expect(await storage.stat(key)).toEqual({
      bytes: first.length + 4,
      sha256: sha(Buffer.concat([first, bytes('tail')])),
    });

    const aborted = await storage.createMultipart('env/a/other.bin', 'application/octet-stream');
    await storage.abortMultipart('env/a/other.bin', aborted);
    await expect(storage.abortMultipart('env/a/other.bin', aborted)).resolves.toBeUndefined();
    await expect(
      storage.completeMultipart('env/a/other.bin', aborted, [{ n: 1, etag: '"x"' }]),
    ).rejects.toThrow();
  });

  it('says at the start whether the store answers', async () => {
    await expect(new S3MediaStorage(options).check()).resolves.toBeUndefined();
    await expect(
      new S3MediaStorage({ ...options, secretAccessKey: 'wrong' }).check(),
    ).rejects.toThrow();
  });
});

describe('MEDIA_STORAGE=s3', () => {
  const base = { DATABASE_URL_APP: 'postgres://unused', MEDIA_STORAGE: 's3' };
  const complete = {
    ...base,
    MEDIA_S3_ENDPOINT: 'https://account.r2.cloudflarestorage.com',
    MEDIA_S3_BUCKET: 'media',
    MEDIA_S3_ACCESS_KEY_ID: 'id',
    MEDIA_S3_SECRET_ACCESS_KEY: 'secret',
  };

  it('reads the store, with the region of R2 by default', () => {
    expect(loadConfig(complete).mediaS3).toEqual({
      endpoint: 'https://account.r2.cloudflarestorage.com',
      region: 'auto',
      bucket: 'media',
      accessKeyId: 'id',
      secretAccessKey: 'secret',
    });
    expect(loadConfig({ ...complete, MEDIA_STORAGE: 'memory' }).mediaS3).toBeUndefined();
  });

  it('names the setting that is missing', () => {
    expect(() => loadConfig(base)).toThrow('MEDIA_S3_ENDPOINT');
    expect(() => loadConfig({ ...complete, MEDIA_S3_BUCKET: undefined })).toThrow(
      'MEDIA_S3_BUCKET',
    );
  });
});

const orgId = newId();
const storeId = newId();
const env: ResolvedEnvironment = {
  id: newId(),
  organizationId: orgId,
  storeId,
  kind: 'production',
  status: 'active',
};
const environments: EnvironmentResolver = {
  byHost: (host) => Promise.resolve(host === '127.0.0.1' ? env : null),
  byId: (id) => Promise.resolve(id === env.id ? env : null),
};

describe('an app on the S3 store', () => {
  type Json = Record<string, unknown>;
  let database: TestDatabase;
  let app: NestFastifyApplication;
  let token: string;
  const call = async (method: 'GET' | 'POST', url: string, body?: Json): Promise<Json> => {
    const response = await app.inject({
      method,
      url: `/admin/api${url}`,
      remoteAddress: '203.0.113.9',
      headers: { host: '127.0.0.1', authorization: `Bearer ${token}` },
      ...(body ? { payload: body } : {}),
    });
    return response.json<Json>();
  };

  beforeAll(async () => {
    database = await startTestDatabase();
    configureDatabase({ appUrl: database.appUrl, platformUrl: database.platformUrl });
    await ensureEventPartitions();
    await seedEventTypes();
    await runInScope({ kind: 'platform' }, () =>
      db.insert(schema.organization).values({
        id: orgId,
        name: 'Org',
        slug: 'media-s3-org',
        primary_email: 'o@example.com',
        default_region_code: 'eu-central',
        home_region_code: 'eu-central',
      }),
    );
    await runInScope({ kind: 'organization', organizationId: orgId }, async () => {
      await db.insert(schema.store).values({
        id: storeId,
        organization_id: orgId,
        name: 'Shop',
        slug: 'shop',
        default_region_code: 'eu-central',
      });
      await db.insert(schema.environment).values({
        id: env.id,
        organization_id: orgId,
        store_id: storeId,
        name: 'Production',
        slug: 'production',
        type: 'production',
        region_code: 'eu-central',
        platform_version: '1.0.0',
        status: 'active',
      });
    });
    await runInScope({ kind: 'environment', organizationId: orgId, environmentId: env.id }, () =>
      provisionMedia(),
    );
    const unlimited = {
      take: () =>
        Promise.resolve({ allowed: true, remaining: 1000, resetSeconds: 0, retryAfterSeconds: 0 }),
    };
    app = await createApp(
      {
        logLevel: 'silent',
        platformDomain: 'example.test',
        mediaPipelineIntervalMs: 50,
        mediaS3: options,
      },
      { environments, rateLimitStore: unlimited },
    );
    await app.init();
    const generated = generateToken('restricted', 'live');
    await runInScope({ kind: 'organization', organizationId: orgId }, () =>
      db.insert(schema.apiKey).values({
        id: newId(),
        organization_id: orgId,
        store_id: storeId,
        environment_id: env.id,
        kind: 'restricted',
        mode: 'live',
        name: 'media writer',
        token_prefix: generated.prefix as 'rk_live_',
        token_hint: generated.hint,
        secret_hash: hashToken(generated.token, DEVELOPMENT_API_KEY_PEPPER),
        hash_key_id: 'v1',
        permissions: ['assets:read', 'assets:write'],
      }),
    );
    token = generated.token;
  });

  afterAll(async () => {
    await app.close().catch(() => undefined);
    await closeDatabase().catch(() => undefined);
    await database.stop();
  });

  it('takes a file at the pre-signed URL and serves its picture', async () => {
    const png = await sharp({
      create: { width: 40, height: 20, channels: 3, background: '#d42a2c' },
    })
      .png()
      .toBuffer();
    const created = await call('POST', '/upload-session', {
      flow: 'direct',
      filename: 'logo.png',
      declared_bytes: png.length,
      declared_mime_type: 'image/png',
    });
    const upload = created['upload'] as { url: string; headers: Record<string, string> };
    expect((await put(upload.url, png, upload.headers)).status).toBe(200);
    await call('POST', `/upload-session/${String((created['session'] as Json)['id'])}/complete`);

    const id = String(created['asset_id']);
    let asset: Json = {};
    for (let attempt = 0; attempt < 100; attempt += 1) {
      asset = await call('GET', `/asset/${id}`);
      if (asset['status'] !== 'processing') break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect(asset).toMatchObject({ status: 'ready', width: 40, height: 20 });

    const urls = await call('POST', '/asset/transform-url', { id, transform: 'w_20' });
    const { pathname, search } = new URL(String(urls['url']));
    const image = await app.inject({ method: 'GET', url: pathname + search });
    expect(image.statusCode).toBe(200);
    expect((await sharp(image.rawPayload).metadata()).width).toBe(20);

    const { Contents = [] } = await client.send(
      new ListObjectsV2Command({ Bucket: options.bucket, Prefix: `env/${env.id}/` }),
    );
    const folders = Contents.map((object) => object.Key?.split('/')[2]);
    expect(folders).toContain('originals');
    expect(folders).not.toContain('staging');
  });
});
