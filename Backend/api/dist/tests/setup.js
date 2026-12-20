/**
 * Runs before every test file (see vitest.config.ts). Populates a dummy
 * environment BEFORE any test imports src/config/env.ts (directly or via
 * app.ts) so `loadEnv()` doesn't crash on missing variables.
 *
 * DATABASE_URL, REDIS_URL and PARSER_SERVICE_URL all point at 127.0.0.1:1 —
 * a loopback port nothing listens on, so connections are refused instantly.
 * That gives fast, deterministic "dependency is down" tests without needing
 * Postgres, Redis or the parser service running (per the ticket's tests section).
 */
process.env['NODE_ENV'] = 'test';
process.env['PORT'] = '3000';
process.env['DATABASE_URL'] = 'postgresql://test:test@127.0.0.1:1/test';
process.env['REDIS_URL'] = 'redis://127.0.0.1:1';
process.env['JWT_SECRET'] = 'test-jwt-secret';
process.env['JWT_REFRESH_SECRET'] = 'test-jwt-refresh-secret';
process.env['FILE_STORAGE_PATH'] = './storage-test';
process.env['PARSER_SERVICE_URL'] = 'http://127.0.0.1:1';
process.env['DEFAULT_BRAND'] = 'default';
process.env['MAIL_FROM'] = 'no-reply@books.test';
process.env['WEB_APP_URL'] = 'http://localhost:5173';
export {};
//# sourceMappingURL=setup.js.map