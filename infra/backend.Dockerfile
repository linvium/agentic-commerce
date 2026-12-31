# API, worker and database migrations in one image, so a release always runs one version of them.
# The service's start command picks one: `node api.js` (default), `node worker.js`, `node migrate.js`.
#   docker build -f infra/backend.Dockerfile -t commerce-backend .
FROM node:24-bookworm-slim AS build
RUN corepack enable pnpm
WORKDIR /src
COPY . .
RUN pnpm install --frozen-lockfile --filter @commerce/api... --filter @commerce/worker... --filter commerce
RUN pnpm exec turbo run build --filter=@commerce/api --filter=@commerce/worker --concurrency=2
RUN pnpm --filter @commerce/api deploy --legacy --prod /app/api \
 && pnpm --filter @commerce/worker deploy --legacy --prod /app/worker
WORKDIR /app
RUN ln -s api/dist/main.js api.js \
 && ln -s api/dist/seed/first-user.js first-user.js \
 && ln -s api/dist/seed/store-key.js store-key.js \
 && ln -s worker/dist/main.js worker.js \
 && ln -s api/node_modules/@commerce/db/dist/migrate.js migrate.js

FROM node:24-bookworm-slim
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app /app
WORKDIR /app
USER node
EXPOSE 4000
CMD ["node", "api.js"]
