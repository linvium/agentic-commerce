# Running outside a developer's machine

The host is not chosen yet (04 §7.1 plans Railway in the EU). Nothing here depends on it.

## Media in Cloudflare R2

The API stores files in a private bucket and is the only one that reads it. The dashboard uploads straight to the bucket with signed URLs. Shops load pictures from the media domain, which is **the API** behind Cloudflare's cache, never the bucket.

### In Cloudflare

1. **R2 object storage → Create bucket.** Jurisdiction: European Union. Leave public access off (no `r2.dev` address and no custom domain).
2. Bucket → **Settings → CORS policy → Add → JSON**, with the dashboard's address:

   ```json
   [
     {
       "AllowedOrigins": ["https://admin.example.com"],
       "AllowedMethods": ["PUT"],
       "AllowedHeaders": ["Content-Type"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

3. **R2 → Overview → API Tokens → Manage → Create Account API token.** Permission **Object Read & Write**, only for this bucket. Cloudflare shows the secret once.
4. When there is a domain: a DNS record for the media host (for example `media.example.com`) that points at the API, with the proxy on.

### In the API service

| Variable                                               | Value                                                                                                      |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `MEDIA_STORAGE`                                        | `s3`                                                                                                       |
| `MEDIA_S3_ENDPOINT`                                    | `https://{account id}.eu.r2.cloudflarestorage.com`; without `.eu` for a bucket outside the EU jurisdiction |
| `MEDIA_S3_BUCKET`                                      | the bucket's name                                                                                          |
| `MEDIA_S3_ACCESS_KEY_ID`, `MEDIA_S3_SECRET_ACCESS_KEY` | from the token; only in the host's secret settings                                                         |
| `MEDIA_HOST`                                           | the media host without `https://`                                                                          |

The API logs `The media object store answers.` after it starts, or the reason why not. An upload that fails in the dashboard while this line is there points to the CORS policy.
