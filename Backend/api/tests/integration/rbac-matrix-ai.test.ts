import type { FastifyInstance } from 'fastify';
import { afterAll } from 'vitest';

import './helpers/live-env.js';
import { enumerateRoutes, runRouteMatrix } from './helpers/t0207-route-matrix.js';
import { isAiRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';

/** Every AI help address against every role: a role without the route's permission is refused by the permission layer. */
const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const routes = enumerateRoutes(app);
await readyTestApp(app);

afterAll(async () => {
  await app.close();
});

// A partner, a firm or a company may hold the key of an admin route; its handler refuses every scope but the platform's.
runRouteMatrix({ getApp: () => app, routes: routes.filter(isAiRoute), handlerForbiddenReasons: ['TENANCY_SCOPE_FORBIDDEN'] });
