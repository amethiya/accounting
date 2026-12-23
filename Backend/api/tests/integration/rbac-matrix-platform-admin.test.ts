import type { FastifyInstance } from 'fastify';
import { afterAll } from 'vitest';

import './helpers/live-env.js';
import { enumerateRoutes, runRouteMatrix, type EnumeratedRoute } from './helpers/t0207-route-matrix.js';
import { isPlatformAdminRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * M46: the permission matrix for the admin portal pages about customers, people and use. See
 * `helpers/t0207-route-matrix.ts` for what this checks.
 */

const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);

afterAll(async () => {
  await app.close();
});

const routes: EnumeratedRoute[] = allRoutes.filter(isPlatformAdminRoute);

// A partner, a firm or a company may hold the key; the handler refuses every scope but the platform's.
runRouteMatrix({ getApp: () => app, routes, handlerForbiddenReasons: ['TENANCY_SCOPE_FORBIDDEN'] });
