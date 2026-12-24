# The API, its background jobs, and (same image, other command) the database migrations.
# Build from the repo root:  docker build -f Backend/api/Dockerfile .

FROM node:22-bookworm-slim AS node

# Ubuntu 24.04, because it packages the PostgreSQL 16 client tools the nightly backup needs
# (they must match the database server) and Playwright supports it for the PDF browser.
FROM ubuntu:24.04 AS base
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates postgresql-client-16 \
  && rm -rf /var/lib/apt/lists/*
COPY --from=node /usr/local/bin /usr/local/bin
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
WORKDIR /app

FROM base AS deps
RUN npm install -g pnpm@10.15.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY Backend/api/package.json Backend/api/
COPY packages/shared/package.json packages/shared/
COPY packages/theme/package.json packages/theme/
COPY packages/config/package.json packages/config/
RUN pnpm install --frozen-lockfile --prod --filter "@books/backend..."

FROM base
ENV NODE_ENV=production \
    PLAYWRIGHT_BROWSERS_PATH=/opt/browsers
COPY --from=deps /app ./
# The browser that turns invoices and reports into PDFs, with the system libraries and fonts it needs.
RUN Backend/api/node_modules/.bin/playwright install --with-deps --only-shell chromium \
  && rm -rf /var/lib/apt/lists/*

COPY packages/shared packages/shared
COPY packages/theme packages/theme
COPY Backend/api Backend/api
# The platform's default brand is read from the web app's brand files.
COPY Frontend/web/src/app/theme/brands Frontend/web/src/app/theme/brands

# Uploads and backups are volumes; a new volume takes its owner from these folders.
RUN useradd --uid 10001 --create-home app \
  && install -d -o app -g app /data/files /data/backups
USER app
WORKDIR /app/Backend/api
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s --retries=5 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/v1/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "--import", "tsx", "src/main.ts"]
