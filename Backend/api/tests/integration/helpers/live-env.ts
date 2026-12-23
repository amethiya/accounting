/**
 * Points `src/config/env.ts` at the real, locally-running Postgres/Redis
 * (docker-compose, HANDOFF §11) instead of `tests/setup.ts`'s deliberately
 * unreachable dummies (127.0.0.1:1) — needed by any integration test that
 * exercises real RLS behaviour, real login, or a real request transaction
 * (B5/B8's tests, T-0205's own "session-variable lifecycle" AC).
 *
 * Import this module FIRST, for its side effect only, before anything else
 * in the test file — and never statically import `src/app.ts` or any module
 * that transitively imports `src/config/env.ts` (db/client.ts included).
 * `env.ts` computes `export const env = loadEnv()` once, at module-import
 * time, so those modules must be loaded with `await import(...)` inside a
 * `beforeAll`, AFTER this file's assignments below have already run —
 * see `tests/integration/tenancy.rls.test.ts` / `security-regressions.test.ts`
 * for the pattern.
 *
 * Each vitest test file gets its own isolated module registry, so this does
 * not affect any other test file — `tests/setup.ts`'s dummies still apply
 * everywhere this helper is not imported.
 *
 * Files that sign in as the demo users cannot share a database at the same time (one session per user), so a parallel
 * run (`vitest run --shard=1/4`) gives each shard its own seeded copy: `TEST_DATABASE_NAME` and `TEST_REDIS_DB` (0-15).
 */
const TEST_DATABASE = process.env['TEST_DATABASE_NAME'] ?? 'bookserp';
process.env['DATABASE_URL'] = `postgresql://books_app:books_app@localhost:5433/${TEST_DATABASE}`;
process.env['DATABASE_MIGRATION_URL'] = `postgresql://books:books@localhost:5433/${TEST_DATABASE}`;
process.env['REDIS_URL'] = `redis://localhost:6380/${process.env['TEST_REDIS_DB'] ?? '0'}`;
process.env['JWT_SECRET'] = 'test-jwt-secret';
process.env['JWT_REFRESH_SECRET'] = 'test-jwt-refresh-secret';
process.env['FILE_STORAGE_PATH'] = './storage-test';
process.env['PARSER_SERVICE_URL'] = 'http://127.0.0.1:1';
process.env['DEFAULT_BRAND'] = 'default';
process.env['MAIL_FROM'] = 'no-reply@books.test';
process.env['WEB_APP_URL'] = 'http://localhost:5173';

/** All sixteen demo users seeded by `src/db/seeds/seed-demo.ts` share this password. */
export const DEMO_PASSWORD = 'Demo@12345';

export function demoEmail(slug: string): string {
  return `demo-${slug}@demo.booksERP.test`;
}
