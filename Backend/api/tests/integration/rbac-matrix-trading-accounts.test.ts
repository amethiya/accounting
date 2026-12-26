import type { FastifyInstance } from 'fastify';
import { afterAll } from 'vitest';

import './helpers/live-env.js';
import { enumerateRoutes, runRouteMatrix } from './helpers/t0207-route-matrix.js';
import { isTradingAccountsRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';

/** Every trading accounts address against every role: a role without the route's permission is refused by the permission layer. */
const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const routes = enumerateRoutes(app);
await readyTestApp(app);

afterAll(async () => {
  await app.close();
});

runRouteMatrix({ getApp: () => app, routes: routes.filter(isTradingAccountsRoute) });
