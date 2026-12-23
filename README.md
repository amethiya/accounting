# BooksERP

A multi-tenant accounting ERP for the Indian market: GST billing, purchases, inventory, banking,
expenses, double-entry books and a full report suite — with a Bank Statement Engine as its hero
feature, white-label partner branding, and a 16-role permission system.

- **What to build** comes from `docs/PRD.pdf`.
- **How to build it** comes from `HANDOFF.md`. Read it at the start of every session.
- **Where we are** is in `PROGRESS.md`.

## Two runtimes

Node owns the entire application — API, business logic, database, RBAC, jobs, exports, AI assistant.
One narrow Python service (`Backend/parser`) does document extraction only: a file goes in, JSON
rows come out. It has no database access and no business logic, and that boundary is not negotiable.

## Prerequisites

| Tool | Version | Check |
|---|---|---|
| Node | 22 LTS | `node --version` |
| pnpm | 10.x | `pnpm --version` |
| Python | 3.12 | `uv python list` |
| uv | latest | `uv --version` |
| Docker | any recent | `docker info` |

Postgres is published on host port **5433** and Redis on **6380**, not their defaults — many
machines already run a native Postgres on 5432 and Redis on 6379, and those win on loopback.
Nothing needs to be stopped or uninstalled.

## First run

```bash
# 1. Node side
pnpm install
docker compose up -d          # postgres + redis only
cp .env.example .env          # then edit the two JWT secrets
pnpm db:migrate
pnpm --filter @books/backend exec playwright install chromium   # once: the browser that renders sales PDFs

# 2. Python parser service
cd Backend/parser
uv sync                       # fetches Python 3.12 and the dependencies
cd ../..

# 3. Everything, one command
pnpm dev:all                  # api + web + admin + parser
```

| Service | URL |
|---|---|
| API | http://localhost:3200/api/v1 |
| API docs (Swagger) | http://localhost:3200/docs |
| User Portal | http://localhost:5175 |
| Admin Portal | http://localhost:5174 |
| Parser service | http://localhost:8100 |

`GET http://localhost:3200/api/v1/health` reports the status of Postgres, Redis and the parser
service in one payload — the fastest way to see whether the whole chain is up.

## Commands

| Command | Does |
|---|---|
| `pnpm dev` | api + web + admin (no parser) |
| `pnpm dev:all` | the above plus the Python parser service |
| `pnpm build` | build every package |
| `pnpm lint` | ESLint across the workspace, including the no-raw-colour and FSD boundary rules |
| `pnpm typecheck` | TypeScript across the workspace |
| `pnpm test` | Vitest across the workspace |
| `pnpm db:generate` | generate a Drizzle migration from the schema |
| `pnpm db:migrate` | apply migrations |
| `pnpm db:seed` | permissions, roles, demo company (Phase 2 onward) |

Demo logins are `demo-<slug>@demo.booksERP.test` with password `Demo@12345` (dev only). T-4208 adds `demo-sales-user-2` (a second Sales User in Demo Company A, whose own receipts `demo-sales-user` cannot see) and follow-up demo data: Demo Company D (self-managed) posts receipts, payments and contras directly against its HDFC Current A/c.

Inside `Backend/parser`: `uv run pytest`, `uv run mypy app`, `uv run ruff check`.

## Layout

```
Backend/api      Fastify API — owns all business logic
Backend/parser   Python FastAPI — document extraction ONLY
Frontend/web     User Portal (React, Feature-Sliced Design)
Frontend/admin   Admin Portal (React, same structure)
packages/shared  types + Zod schemas shared by the API and both portals
packages/ui      themed design-system components
packages/theme   design tokens + brand JSON files — the white-label core
packages/config  shared eslint / tsconfig / prettier
knowledge-base/  Obsidian vault — feature-to-feature dependency map, open as a vault
.claude/agents/  named agents (architect, backend-dev, frontend-dev, parser-dev, test-engineer, reviewer, scaffolder, knowledge-curator)
.claude/skills/  feature-workflow (ticket-to-review sequence), coding-standards (fast HANDOFF lookup), obsidian-update (keep knowledge-base/ current)
```

Mobile (`React Native`) is out of scope until the final phase (PRD §6) and has no folder yet — it
gets created when Phase 8 starts.

## White-labeling

Every colour, radius and font comes from a brand JSON file in `packages/theme/brands/`. Change one
value in `default.json` and both portals restyle; no component contains a colour. Adding a partner
brand is one JSON file and nothing else. If it ever needs a code change, the theme system is wrong
and gets fixed.

## Docker

`docker-compose.yml` runs only Postgres and Redis, for day-to-day coding. `docker-compose.prod.yml` runs the whole
app in containers, on your computer or on a server: see [docs/docker.md](docs/docker.md).
