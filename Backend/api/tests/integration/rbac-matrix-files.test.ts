import type { FastifyInstance } from 'fastify';
import { rmSync } from 'node:fs';
import { afterAll } from 'vitest';

import { TEST_STORAGE } from './helpers/files-env.js';
import { enumerateRoutes, runRouteMatrix } from './helpers/t0207-route-matrix.js';
import { isFilesRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';

/** T-2601 - every role against every company file store route (the permission key only; see `files-t2601.test.ts` for the rest). */
const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);

afterAll(async () => {
  await app.close();
  rmSync(TEST_STORAGE, { recursive: true, force: true });
});

runRouteMatrix({ getApp: () => app, routes: allRoutes.filter(isFilesRoute) });
