import type { FastifyInstance } from 'fastify';
import { afterAll } from 'vitest';

import './helpers/files-env.js';
import { enumerateRoutes, runRouteMatrix, type EnumeratedRoute } from './helpers/t0207-route-matrix.js';
import { isFirmPeopleRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';

/** Every role against an accounting firm's clients, people and invitations. See `rbac-matrix-masters-a.test.ts` for what this suite checks. */

const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);

afterAll(async () => {
  await app.close();
});

const routes: EnumeratedRoute[] = allRoutes.filter(isFirmPeopleRoute);

// The firm in the address is a made-up one, so a real firm's own staff are told it is not theirs.
runRouteMatrix({ getApp: () => app, routes, handlerForbiddenReasons: ['TENANCY_PATH_SCOPE_MISMATCH'] });
