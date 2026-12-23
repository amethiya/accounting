import type { FastifyInstance } from 'fastify';
import { afterAll } from 'vitest';

import './helpers/files-env.js';
import { enumerateRoutes, runRouteMatrix, type EnumeratedRoute } from './helpers/t0207-route-matrix.js';
import { isClientWorkRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';

/** Every role against a firm's dashboard and requests, and the client's side of them. See `rbac-matrix-masters-a.test.ts` for what this suite checks. */

const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);

afterAll(async () => {
  await app.close();
});

const routes: EnumeratedRoute[] = allRoutes.filter(isClientWorkRoute);

// The firm dashboard opens only for someone acting as a firm.
runRouteMatrix({ getApp: () => app, routes, handlerForbiddenReasons: ['TENANCY_SCOPE_FORBIDDEN'] });
