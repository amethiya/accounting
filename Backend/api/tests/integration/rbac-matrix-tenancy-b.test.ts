import type { FastifyInstance } from 'fastify';
import { afterAll } from 'vitest';

import './helpers/live-env.js';
import { enumerateRoutes, runRouteMatrix, type EnumeratedRoute } from './helpers/t0207-route-matrix.js';
import { isTenancyPartnersRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * T-0207 — the tenancy module's route-surface matrix, part 2 of 4
 * (rate-limit budget): the `partners` routes. See
 * `helpers/t0207-route-matrix.ts` for what this checks.
 */

const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);

afterAll(async () => {
  await app.close();
});

const routes: EnumeratedRoute[] = allRoutes.filter(isTenancyPartnersRoute);

runRouteMatrix({ getApp: () => app, routes });
