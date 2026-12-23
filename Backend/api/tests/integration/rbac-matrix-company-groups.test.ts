import type { FastifyInstance } from 'fastify';
import { afterAll } from 'vitest';

// See helpers/live-env.ts's doc comment — imported first, for its side
// effect, before the dynamic import() of src/app.js below.
import './helpers/live-env.js';
import { enumerateRoutes, runRouteMatrix, type EnumeratedRoute } from './helpers/t0207-route-matrix.js';
import { isCompanyGroupsRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';

/** M25: every role against the group report routes (see `helpers/t0207-route-matrix.ts`). */
const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);

afterAll(async () => {
  await app.close();
});

const routes: EnumeratedRoute[] = allRoutes.filter(isCompanyGroupsRoute);

runRouteMatrix({ getApp: () => app, routes });
