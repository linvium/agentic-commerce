# The hosted checkout (Next.js). Its settings are read at run time.
#   docker build -f infra/checkout.Dockerfile -t commerce-checkout .
FROM node:24-bookworm-slim AS build
RUN corepack enable pnpm
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /src
COPY . .
RUN pnpm install --frozen-lockfile --filter @commerce/hosted-checkout... --filter commerce
RUN pnpm exec turbo run build --filter=@commerce/hosted-checkout
RUN pnpm --filter @commerce/hosted-checkout deploy --legacy --prod /app \
 && rm -rf /app/.next && cp -r apps/hosted-checkout/.next /app/.next && rm -rf /app/.next/cache

FROM node:24-bookworm-slim
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3300
COPY --from=build --chown=node:node /app /app
WORKDIR /app
USER node
EXPOSE 3300
# Next reads PORT.
CMD ["node", "node_modules/next/dist/bin/next", "start"]
