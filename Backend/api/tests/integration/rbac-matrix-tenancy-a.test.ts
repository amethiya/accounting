import type { FastifyInstance } from 'fastify';
import { afterAll } from 'vitest';

import './helpers/live-env.js';
import { enumerateRoutes, runRouteMatrix, type EnumeratedRoute } from './helpers/t0207-route-matrix.js';
import { isTenancyCompaniesRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * T-0207 — the tenancy module's route-surface matrix, part 1 of 4
 * (rate-limit budget): the `companies` routes (list/get/switch/create/update).
 * See `helpers/t0207-route-matrix.ts` for what this checks — this suite is
 * the generic permission-KEY sweep across the ENTIRE route surface;
 * `tenancy-t0209-*.test.ts` is where the deep, per-route containment tests
 * for this module live.
 */

const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);

afterAll(async () => {
  await app.close();
});

const routes: EnumeratedRoute[] = allRoutes.filter(isTenancyCompaniesRoute);

runRouteMatrix({ getApp: () => app, routes });
