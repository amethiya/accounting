import type { FastifyInstance } from 'fastify';
import { afterAll } from 'vitest';

import './helpers/files-env.js';
import { enumerateRoutes, runRouteMatrix, type EnumeratedRoute } from './helpers/t0207-route-matrix.js';
import { isPaymentTrackingRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';

/** Every role against who owes what, reminders, and the dashboard. See `rbac-matrix-masters-a.test.ts` for what this suite checks. */

const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);

afterAll(async () => {
  await app.close();
});

const routes: EnumeratedRoute[] = allRoutes.filter(isPaymentTrackingRoute);

// Each report also needs the key of the records it shows.
runRouteMatrix({
  getApp: () => app,
  routes,
  extraKeys: {
    'GET /api/v1/payment-tracking/reminders': ['sales.view'],
    'GET /api/v1/payment-tracking/reminders/template': ['sales.view'],
    'GET /api/v1/payment-tracking/reminders/:id': ['sales.view'],
    'GET /api/v1/payment-tracking/follow-ups': ['sales.view'],
  },
});
