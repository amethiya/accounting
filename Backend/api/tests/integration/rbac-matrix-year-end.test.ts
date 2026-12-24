import type { FastifyInstance } from 'fastify';
import { afterAll } from 'vitest';

// See helpers/live-env.ts's doc comment — imported first, for its side
// effect, before the dynamic import() of src/app.js below.
import './helpers/live-env.js';
import { enumerateRoutes, runRouteMatrix, type EnumeratedRoute } from './helpers/t0207-route-matrix.js';
import { isYearEndRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';

/** T-2001..T-2003: every role against the closing checklist, close, reopen and carry-forward (see `helpers/t0207-route-matrix.ts`). */
const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);

afterAll(async () => {
  await app.close();
});

const routes: EnumeratedRoute[] = allRoutes.filter(isYearEndRoute);

runRouteMatrix({
  getApp: () => app,
  routes,
  // The carry-forward proof shows balances, so it needs the profit-figure keys as well (DECISIONS T-2002).
  extraKeys: { 'GET /api/v1/accounting/financial-years/:id/carry-forward': ['reports.export'] },
});
