import type { FastifyInstance } from 'fastify';
import { afterAll } from 'vitest';

import './helpers/files-env.js';
import { enumerateRoutes, runRouteMatrix, type EnumeratedRoute } from './helpers/t0207-route-matrix.js';
import { isAccountingRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';

/** Every role against vouchers, day book, ledgers and trial balance. See `rbac-matrix-masters-a.test.ts` for what this suite checks. */

const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);

afterAll(async () => {
  await app.close();
});

const routes: EnumeratedRoute[] = allRoutes.filter(isAccountingRoute);

// Removing a lost audit password is for our support staff only (T-6506).
runRouteMatrix({ getApp: () => app, routes, handlerForbiddenReasons: ['ACCOUNTING_AUDIT_RESET_SUPPORT_ONLY'] });
