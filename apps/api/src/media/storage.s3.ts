import { createHash } from 'node:crypto';
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CopyObjectCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { MediaStorage } from './ports.js';

export type S3MediaStorageOptions = {
  /** The S3 API of the store; for R2 `https://{account}.r2.cloudflarestorage.com` (04 §7.2). */
  endpoint: string;
  /** R2 has one region, `auto`. */
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
};

/**
 * The object store of every deployed environment: Cloudflare R2, or any other store that speaks
 * the S3 API. The bucket is private. Browsers PUT to pre-signed URLs, so its CORS policy has to
 * allow the dashboard's origin and expose `ETag` (F09 §8.1.3); files are read through the
 * delivery route only.
 */
export class S3MediaStorage implements MediaStorage {
  readonly #client: S3Client;
  readonly #bucket: string;

  constructor(options: S3MediaStorageOptions) {
    this.#bucket = options.bucket;
    this.#client = new S3Client({
      endpoint: options.endpoint,
      region: options.region,
      forcePathStyle: true,
      credentials: {
        accessKeyId: options.accessKeyId,
        secretAccessKey: options.secretAccessKey,
      },
      // By default the SDK signs a CRC32 of the empty body into pre-signed URLs, which no upload matches.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      requestHandler: { connectionTimeout: 5_000, socketTimeout: 60_000 },
    });
  }

  /** Throws when the store cannot be reached or refuses the credentials or the bucket. */
  async check(): Promise<void> {
    await this.#client.send(new ListObjectsV2Command({ Bucket: this.#bucket, MaxKeys: 1 }));
  }

  /** The signature covers size and type, so the URL takes exactly the declared file (BR-F09-33). */
  async presignPut(
    key: string,
    input: { bytes: number; contentType: string; ttlSeconds: number },
  ): Promise<{ url: string; headers: Record<string, string>; expiresAt: Date }> {
    const expiresAt = new Date(Date.now() + input.ttlSeconds * 1000);
    const url = await getSignedUrl(
      this.#client,
      new PutObjectCommand({
        Bucket: this.#bucket,
        Key: key,
        ContentLength: input.bytes,
        ContentType: input.contentType,
      }),
      {
        expiresIn: input.ttlSeconds,
        signableHeaders: new Set(['host', 'content-length', 'content-type']),
      },
    );
    return {
      url,
      headers: { 'Content-Type': input.contentType, 'Content-Length': String(input.bytes) },
      expiresAt,
    };
  }

  async createMultipart(key: string, contentType: string): Promise<string> {
    const { UploadId } = await this.#client.send(
      new CreateMultipartUploadCommand({
        Bucket: this.#bucket,
        Key: key,
        ContentType: contentType,
      }),
    );
    if (UploadId === undefined) throw new Error('The object store returned no upload id.');
    return UploadId;
  }

  async presignPart(
    key: string,
    uploadId: string,
    part: number,
    ttlSeconds: number,
  ): Promise<{ url: string; expiresAt: Date }> {
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
    const url = await getSignedUrl(
      this.#client,
      new UploadPartCommand({
        Bucket: this.#bucket,
        Key: key,
        UploadId: uploadId,
        PartNumber: part,
      }),
      { expiresIn: ttlSeconds },
    );
    return { url, expiresAt };
  }

  async completeMultipart(
    key: string,
    uploadId: string,
    parts: { n: number; etag: string }[],
  ): Promise<void> {
    await this.#client.send(
      new CompleteMultipartUploadCommand({
        Bucket: this.#bucket,
        Key: key,
        UploadId: uploadId,
        MultipartUpload: {
          Parts: [...parts]
            .sort((a, b) => a.n - b.n)
            .map(({ n, etag }) => ({ PartNumber: n, ETag: etag })),
        },
      }),
    );
  }

  async abortMultipart(key: string, uploadId: string): Promise<void> {
    try {
      await this.#client.send(
        new AbortMultipartUploadCommand({ Bucket: this.#bucket, Key: key, UploadId: uploadId }),
      );
    } catch (error) {
      // Already completed, aborted, or removed by the bucket's lifecycle rule.
      if (!isNamed(error, 'NoSuchUpload')) throw error;
    }
  }

  /** S3 keeps no SHA-256 of an upload, so the object is read once, without holding it in memory. */
  async stat(key: string): Promise<{ bytes: number; sha256: string } | null> {
    const body = await this.#read(key);
    if (body === null) return null;
    const hash = createHash('sha256');
    let bytes = 0;
    for await (const chunk of body.transformToWebStream() as AsyncIterable<Uint8Array>) {
      hash.update(chunk);
      bytes += chunk.byteLength;
    }
    return { bytes, sha256: hash.digest('hex') };
  }

  async get(key: string): Promise<Uint8Array | null> {
    const body = await this.#read(key);
    return body === null ? null : body.transformToByteArray();
  }

  async put(key: string, body: Uint8Array, contentType: string): Promise<void> {
    await this.#client.send(
      new PutObjectCommand({
        Bucket: this.#bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async copy(from: string, to: string): Promise<void> {
    await this.#client.send(
      new CopyObjectCommand({
        Bucket: this.#bucket,
        CopySource: [this.#bucket, ...from.split('/')].map(encodeURIComponent).join('/'),
        Key: to,
      }),
    );
  }

  async delete(key: string): Promise<void> {
    await this.#client.send(new DeleteObjectCommand({ Bucket: this.#bucket, Key: key }));
  }

  async #read(key: string) {
    try {
      const { Body } = await this.#client.send(
        new GetObjectCommand({ Bucket: this.#bucket, Key: key }),
      );
      return Body ?? null;
    } catch (error) {
      if (isNamed(error, 'NoSuchKey')) return null;
      throw error;
    }
  }
}

function isNamed(error: unknown, name: string): boolean {
  return error instanceof Error && error.name === name;
}
