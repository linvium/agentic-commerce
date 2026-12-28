# The dashboard: static files, and a proxy that sends its API calls to the organization API, so the
# browser sees one origin and the image needs no rebuild per environment.
#   docker build -f infra/admin.Dockerfile -t commerce-admin .
FROM node:24-bookworm-slim AS build
RUN corepack enable pnpm
WORKDIR /src
COPY . .
RUN pnpm install --frozen-lockfile --filter @commerce/admin... --filter commerce
RUN pnpm exec turbo run build --filter=@commerce/admin

FROM nginxinc/nginx-unprivileged:1.29-alpine
# API_URL: where nginx reaches the API. API_HOST_HEADER: the organization host, api.{PLATFORM_DOMAIN}.
ENV PORT=8080 NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
COPY infra/admin.nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /src/apps/admin/dist /usr/share/nginx/html
EXPOSE 8080
