import type { FastifyInstance } from 'fastify';
import { afterAll } from 'vitest';

import './helpers/files-env.js';
import { enumerateRoutes, runRouteMatrix } from './helpers/t0207-route-matrix.js';
import { isSignOffsRoute, isWhatsAppRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';

/** Every role against every sign-off and WhatsApp route (the permission key only; see `sign-offs.test.ts` for the rest). */
const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);

afterAll(() => app.close());

runRouteMatrix({ getApp: () => app, routes: allRoutes.filter((r) => isSignOffsRoute(r) || isWhatsAppRoute(r)), handlerForbiddenReasons: ['SIGN_OFF_PRACTICE_ONLY', 'SIGN_OFF_CLIENT_ONLY'] });
