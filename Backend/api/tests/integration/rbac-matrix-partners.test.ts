import type { FastifyInstance } from 'fastify';
import { afterAll } from 'vitest';

import './helpers/live-env.js';
import { enumerateRoutes, runRouteMatrix, type EnumeratedRoute } from './helpers/t0207-route-matrix.js';
import { isPartnerOnboardingRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * M44: the permission matrix for partner onboarding, a partner's people and invitations, and bulk clients. See
 * `helpers/t0207-route-matrix.ts` for what this checks.
 */

const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);

afterAll(async () => {
  await app.close();
});

const routes: EnumeratedRoute[] = allRoutes.filter(isPartnerOnboardingRoute);

runRouteMatrix({ getApp: () => app, routes });
