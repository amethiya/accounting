# One front end as plain files behind a small web server. APP picks which: web, admin or site.
# Build from the repo root:  docker build -f Frontend/Dockerfile --build-arg APP=web .

FROM node:22-bookworm-slim AS build
RUN npm install -g pnpm@10.15.1
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY Frontend/web/package.json Frontend/web/
COPY Frontend/admin/package.json Frontend/admin/
COPY Frontend/site/package.json Frontend/site/
COPY packages/shared/package.json packages/shared/
COPY packages/ui/package.json packages/ui/
COPY packages/theme/package.json packages/theme/
COPY packages/config/package.json packages/config/
RUN pnpm install --frozen-lockfile --filter "@books/frontend..." --filter "@books/admin..." --filter "@books/site..."
COPY packages packages
COPY Frontend Frontend

ARG APP
# Public addresses, compiled into the pages. Never pass a secret here: everyone can read these files.
# /api/v1 has no host on purpose: the reverse proxy serves the API on the same address as each front end.
ARG VITE_API_URL=/api/v1
ARG VITE_WEB_APP_URL=http://localhost:8080
ARG VITE_ADMIN_URL=http://localhost:8081
ARG VITE_SITE_URL=http://localhost
RUN case "$APP" in web|admin|site) ;; *) echo "Set --build-arg APP=web, admin or site" >&2; exit 1 ;; esac \
  && export VITE_API_URL VITE_WEB_APP_URL VITE_ADMIN_URL VITE_SITE_URL \
  && cd "Frontend/$APP" && pnpm build && mv dist /srv/app

FROM caddy:2-alpine
COPY Frontend/docker/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /srv/app /srv
USER nobody
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --retries=5 CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/index.html"]
