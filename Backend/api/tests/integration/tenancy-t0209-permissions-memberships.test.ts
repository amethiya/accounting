import type { FastifyInstance } from 'fastify';
import type { Client } from 'pg';
import { afterAll, beforeAll } from 'vitest';

import { createBareUser, loadDemoIds, type DemoIds } from './helpers/t0209-fixtures.js';
import { buildMembershipRoutes } from './helpers/t0209-permission-routes.js';
import { runPermissionMatrix } from './helpers/t0209-permission-runner.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * T-0209 — per-endpoint permission tests across all 16 seeded roles for the
 * 3 company-membership routes (GET list, POST, DELETE). See
 * `helpers/t0209-permission-runner.ts`'s header comment for why this is
 * split into three files by resource group (rate-limit budget).
 */

let app: FastifyInstance;
let adminClient: Client;
let demo: DemoIds;
let membershipTargetUserId: string;

beforeAll(async () => {
  const pg = await import('pg');
  adminClient = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await adminClient.connect();
  demo = await loadDemoIds(adminClient);
  membershipTargetUserId = (await createBareUser(adminClient, 'perm-matrix-post')).userId;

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
  routes: buildMembershipRoutes(() => demo, () => membershipTargetUserId),
});
