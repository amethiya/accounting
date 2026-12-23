import type { FastifyInstance } from 'fastify';
import { afterAll, expect, it } from 'vitest';

import './helpers/live-env.js';
import { enumerateRoutes, runRouteMatrix, type EnumeratedRoute } from './helpers/t0207-route-matrix.js';
import { isSalesShareRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * T-2702 — every role against the invoice sharing routes (`sales.share`), and the two public routes without a login. What a
 * link shows, and when it stops working, is in `sales-t2702-invoice-sharing.test.ts`.
 */

const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);

afterAll(async () => {
  await app.close();
});

const routes: EnumeratedRoute[] = allRoutes.filter(isSalesShareRoute);

it('only the customer side is public; everything else asks for sales.share', () => {
  expect(Object.fromEntries(routes.map((r) => [`${r.method} ${r.url.replace('/api/v1', '')}`, r.config.public ? 'public' : r.config.requiredPermission]))).toEqual({
    'GET /sales/invoices/:id/share': 'sales.share',
    'POST /sales/invoices/:id/share': 'sales.share',
    'POST /sales/invoices/:id/share/email': 'sales.share',
    'POST /sales/invoices/:id/share/revoke': 'sales.share',
    'POST /public/shared-invoice/lookup': 'public',
    'POST /public/shared-invoice/pdf': 'public',
  });
});

runRouteMatrix({ getApp: () => app, routes });
