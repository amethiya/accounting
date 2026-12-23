import type { FastifyInstance } from 'fastify';
import { afterAll } from 'vitest';

import './helpers/live-env.js';
import { enumerateRoutes, runRouteMatrix, type EnumeratedRoute } from './helpers/t0207-route-matrix.js';
import { isPlansAndSubscriptionsRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';

/** T-2201..T-2204: every role against plans and subscriptions. See `helpers/t0207-route-matrix.ts` for what this checks. */

const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);

afterAll(async () => {
  await app.close();
});

const routes: EnumeratedRoute[] = allRoutes.filter(isPlansAndSubscriptionsRoute);

// The seller's routes are for platform staff and the billing pages for the customer itself; the controller refuses every other scope.
runRouteMatrix({ getApp: () => app, routes, handlerForbiddenReasons: ['TENANCY_SCOPE_FORBIDDEN'] });
