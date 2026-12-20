import type { FastifyInstance } from 'fastify';
import type { Client } from 'pg';
import { afterAll, beforeAll } from 'vitest';

import { loadDemoIds, type DemoIds } from './helpers/t0209-fixtures.js';
import { buildPartnerRoutes } from './helpers/t0209-permission-routes.js';
import { runPermissionMatrix } from './helpers/t0209-permission-runner.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * T-0209 — per-endpoint permission tests across all 16 seeded roles for the
 * 4 partner routes (GET list, GET :id, POST, PATCH). See
 * `helpers/t0209-permission-runner.ts`'s header comment for why this is
 * split into three files by resource group (rate-limit budget) and why the
 * expected outcome per cell is computed from the seed rather than
 * hand-transcribed from the ticket's prose.
 */

let app: FastifyInstance;
let adminClient: Client;
let demo: DemoIds;

beforeAll(async () => {
  const pg = await import('pg');
  adminClient = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await adminClient.connect();
  demo = await loadDemoIds(adminClient);

  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
}, 30_000);

afterAll(async () => {
  await app.close();
  await adminClient.end();
});

runPermissionMatrix({
  getApp: () => app,
  getAdminClient: () => adminClient,
  getDemo: () => demo,
  routes: buildPartnerRoutes(() => demo),
});
