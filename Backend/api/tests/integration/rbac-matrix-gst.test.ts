import type { FastifyInstance } from 'fastify';
import { afterAll } from 'vitest';

import './helpers/files-env.js';
import { enumerateRoutes, runRouteMatrix, type EnumeratedRoute } from './helpers/t0207-route-matrix.js';
import { isGstRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';

/** Every role against GST settings, readiness, returns and matching. See `rbac-matrix-masters-a.test.ts` for what this suite checks. */

const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);

afterAll(async () => {
  await app.close();
});

const routes: EnumeratedRoute[] = allRoutes.filter(isGstRoute);

// The admin routes: a firm or a company may hold settings.view, and the handler refuses every scope but the platform's.
runRouteMatrix({ getApp: () => app, routes, handlerForbiddenReasons: ['TENANCY_SCOPE_FORBIDDEN'] });
