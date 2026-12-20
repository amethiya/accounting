# T-0101 — Phase 1: monorepo scaffolding

**Phase:** 1 · **Blocks:** every later ticket · **Depends on:** nothing

## Goal

Stand up the empty skeleton of the whole system so that all four runtimes start, talk to each other, and are styled by the theme system. No business logic, no database tables beyond what a migration smoke-test needs, no features.

## Scope — in

- pnpm workspace root: `pnpm-workspace.yaml`, root `package.json` with the dev scripts, `.gitignore`, `.env.example`, `README.md` covering both runtimes.
- `packages/config` — shared ESLint, TypeScript and Prettier configuration consumed by every other package, including the no-raw-hex rule and the FSD import-boundary rule.
- `packages/theme` — base and semantic tokens, `brands/default.json`, `brands/example-partner.json`, `generateCssVars.ts`.
- `packages/ui` — a small set of themed primitives (Button, Card, Input, Badge) proving components consume CSS variables only.
- `packages/shared` — `parser-contract.ts` (Zod) plus the shared error envelope and pagination types.
- `backend` — Fastify 5 + TypeScript strict, Zod type provider, Swagger UI, Pino, error-envelope plugin, `/api/v1/health`, Drizzle configured against Postgres with one smoke migration, and a `parser-client.ts` that calls the parser service.
- `frontend` and `admin` — Vite + React 18 + TypeScript strict + Tailwind wired to the theme CSS variables, FSD folder skeleton, one page each that renders themed UI primitives.
- `services/parser` — FastAPI skeleton on port 8100 with `/health` and stubbed `/v1/extract/statement` and `/v1/extract/receipt` returning fixture data that satisfies the Pydantic contract.
- `docker-compose.yml` — Postgres 16 and Redis only.
- Vitest configured in `backend` and both frontends; pytest configured in `services/parser`.

## Scope — out

Auth, RBAC, tenancy, any business module, any real parsing, any UI beyond the skeleton page, mobile.

## Data changes

One smoke migration only, to prove the Drizzle migration path works end to end. No business tables.

## Endpoints

- `GET /api/v1/health` — returns `{ status, uptime, db, redis, parser }`, where `parser` is the result of calling the parser service's `/health`.
- Parser: `GET /health`, `POST /v1/extract/statement`, `POST /v1/extract/receipt` (stubs).

## Permission keys

None — RBAC arrives in Phase 2. Every route added here carries a `TODO(rbac)` marker so the Phase 2 fail-closed audit can find them.

## Acceptance criteria

1. `pnpm install` succeeds from a clean checkout.
2. `docker compose up -d` starts Postgres and Redis, and `pnpm db:migrate` applies the smoke migration.
3. `pnpm dev` starts api, web and admin concurrently; `pnpm dev:all` also starts the parser service.
4. `GET /api/v1/health` returns 200 and reports the parser service as reachable — proving Node calls the stub end to end.
5. **Changing one value in `packages/theme/brands/default.json` visibly restyles both frontends** with no other edit.
6. `pnpm lint` and `pnpm typecheck` are clean across the workspace; `mypy` is clean in the parser service.
7. No hex colour exists anywhere in `apps/**` or `packages/ui/**` — the ESLint rule proves it.

## Tests

- API: health endpoint returns 200 and includes parser status; error envelope shape.
- Parser: `/health` returns ok; both stub endpoints validate against the Pydantic models under pytest.
- Contract: the stub statement response validates against both `parser-contract.ts` (Zod) and `models.py` (Pydantic).
- Theme: `generateCssVars()` produces one CSS variable per brand token, and a changed brand value changes the generated output.
- Lint: a fixture file containing a raw hex colour fails the ESLint rule; a fixture importing upward across FSD layers fails the boundary rule.
