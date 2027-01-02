# Running outside a developer's machine

The host is not chosen yet (04 §7.1 plans Railway in the EU). Nothing here depends on it: it needs to run Docker images, Postgres 17 and Redis.

## Images

Built from the repository root. Settings are read at run time, so staging and production run the same image.

| Image           | Build                                                              | Runs                                                                                                            |
| --------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Backend         | `docker build -f infra/backend.Dockerfile -t commerce-backend .`   | API: default command, port 4000 (or `PORT`), probes `/healthz` and `/readyz`. Worker: `node worker.js`, no port |
| Dashboard       | `docker build -f infra/admin.Dockerfile -t commerce-admin .`       | Port 8080 (or `PORT`), probe `/healthz`                                                                         |
| Hosted checkout | `docker build -f infra/checkout.Dockerfile -t commerce-checkout .` | Port 3300 (or `PORT`), probe `/healthz`                                                                         |

The shops have their own image in their repository.

## First start

1. Postgres: create the three roles of [packages/db/README.md](../packages/db/README.md#roles-in-staging-and-production), each with its own password.
2. Migrations, before every release: the backend image with `node migrate.js` and `DATABASE_URL_OWNER`. No other service gets that variable.
3. Redis: persistence on (`appendonly yes`) and `maxmemory-policy noeviction`. It holds work that is waiting, such as emails; a Redis that restarts empty loses it. The repeating jobs come back by themselves within a minute.
4. Start the API, the worker, the dashboard and the checkout.
5. The first dashboard user with their organization and stores, once: the backend image with the API's variables, `node first-user.js`, and `FIRST_USER_EMAIL`, `FIRST_USER_PASSWORD` (12+ characters), `FIRST_USER_NAME`, `FIRST_ORGANIZATION` (its name) and `FIRST_STORES` (names, comma separated). Without [emails](#emails-of-the-platform) this is the only way to the first user; with them, people can also sign up at `/sign-up` or from an invitation. It refuses when a user exists. More stores are created in the dashboard, under Stores.

## Connecting a shop

A shop needs keys of its store. They are created in the dashboard, under Settings › API keys. To make the first secret keys of several stores at once, as the setup scripts need them: the backend image with the API's variables, `node store-key.js`, `ORGANIZATION` (the organization's address, `/o/{address}`) and `STORES` (store addresses, comma separated) prints a secret key per store, as the JSON that the setup scripts of the shop repository read. **Such a key can change everything in its store**: keep the output off shared logs. Running the command again ends the keys it made before.

## Domains

With `PLATFORM_DOMAIN=example.com`:

| Host                           | Points at                                                                                                                                |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `api.example.com`              | API (dashboard operations)                                                                                                               |
| `*.eu-central.api.example.com` | API; each environment has its own host, such as `myshop-production.eu-central.api.example.com`. The certificate must cover this wildcard |
| `admin.example.com`            | Dashboard                                                                                                                                |
| `checkout.example.com`         | Hosted checkout                                                                                                                          |
| `media.example.com`            | API, behind Cloudflare's cache (below)                                                                                                   |
| `t.example.com`                | API; links in marketing emails                                                                                                           |

## Variables

Every key is its own random value (`openssl rand -hex 32`), kept in the host's secret settings and in a password manager. **Changing one later breaks what it protects**: stored provider credentials cannot be opened, gift cards and API keys stop working.

### API

| Variable                                                                                                                                                                                                        | Value                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL_APP`, `DATABASE_URL_PLATFORM`, `REDIS_URL`                                                                                                                                                        | the database (roles `commerce_app` and `commerce_platform`) and Redis                                                                                                         |
| `PLATFORM_DOMAIN`                                                                                                                                                                                               | `example.com`                                                                                                                                                                 |
| `DASHBOARD_BASE_URL`, `DASHBOARD_URL`, `AUTH_ALLOWED_ORIGINS`                                                                                                                                                   | `https://admin.example.com`                                                                                                                                                   |
| `HOSTED_CHECKOUT_URL`                                                                                                                                                                                           | `https://checkout.example.com`                                                                                                                                                |
| `TRACKING_HOST`                                                                                                                                                                                                 | `t.example.com`                                                                                                                                                               |
| `TRUST_PROXY`                                                                                                                                                                                                   | the addresses of the proxies in front of the API, for example `uniquelocal` for a private network. Without it every visitor has the proxy's address and shares one rate limit |
| `SHOPPER_IP_SECRET`                                                                                                                                                                                             | a key, the same value as in the hosted checkout. Without it all checkout shoppers share one rate limit                                                                        |
| Keys: `BETTER_AUTH_SECRET`, `CURSOR_SIGNING_KEY`, `PREVIEW_SIGNING_KEY`, `API_KEY_PEPPER`, `GIFT_CARD_SECRET_KEY`, `WEBHOOK_SECRET_KEY`, `MESSAGING_TOKEN_KEY`, `CHECKOUT_RECOVERY_KEY`, `MEDIA_SIGNING_MASTER` | the API does not start without them (without the last it signs with `BETTER_AUTH_SECRET`)                                                                                     |
| `PLATFORM_SMTP_URL`, `PLATFORM_EMAIL_FROM`                                                                                                                                                                      | see [Emails of the platform](#emails-of-the-platform)                                                                                                                         |
| `MEDIA_*`                                                                                                                                                                                                       | see [Media in Cloudflare R2](#media-in-cloudflare-r2)                                                                                                                         |

### Worker

`DATABASE_URL_APP`, `DATABASE_URL_PLATFORM`, `REDIS_URL` and `WEBHOOK_SECRET_KEY`, the same values as the API.

### Dashboard

| Variable          | Value                                                                                                          |
| ----------------- | -------------------------------------------------------------------------------------------------------------- |
| `API_URL`         | where it reaches the API: the host's private address (`http://api.internal:4000`) or `https://api.example.com` |
| `API_HOST_HEADER` | `api.example.com`                                                                                              |

### Hosted checkout

| Variable                        | Value                                                                                                    |
| ------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `HOSTED_CHECKOUT_KEYS`          | JSON: environment id to its publishable key, `{"env_…":"pk_…"}`                                          |
| `HOSTED_CHECKOUT_API_URLS`      | JSON: environment id to its API host, `{"env_…":"https://myshop-production.eu-central.api.example.com"}` |
| `HOSTED_CHECKOUT_COOKIE_SECRET` | a key, as above                                                                                          |
| `HOSTED_CHECKOUT_PUBLIC_URL`    | `https://checkout.example.com`                                                                           |
| `SHOPPER_IP_SECRET`             | the same value as in the API                                                                             |
| `HOSTED_CHECKOUT_PROXY_HOPS`    | how many proxies in front of it add to `X-Forwarded-For`; 1 when left out                                |

## Emails of the platform

Confirming an address, resetting a password, invitations and alerts for the team. The merchant's emails to shoppers have their own connection, in the dashboard. Any provider with SMTP works (Resend, Postmark, Amazon SES and others):

1. At the provider: add the domain, and put the DNS records it shows (SPF, DKIM) at the domain. Create an SMTP account or an API key for sending only.
2. In the API service:

   | Variable              | Value                                                                                                                                                                                                                                            |
   | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
   | `PLATFORM_SMTP_URL`   | `smtps://user:password@host:465`, or `smtp://user:password@host:587` for STARTTLS; signs such as `@` or `/` in the password are percent-encoded. With Resend: `smtps://resend:{API key}@smtp.resend.com:465`. Only in the host's secret settings |
   | `PLATFORM_EMAIL_FROM` | the sender, `Olymp <no-reply@example.com>`, in the domain from step 1                                                                                                                                                                            |

The API logs `The mail server answers.` after it starts, or the reason why not. An email that cannot be sent is tried again for about 20 minutes, then the API logs that it was given up.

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
