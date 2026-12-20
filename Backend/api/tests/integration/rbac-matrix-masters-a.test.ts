import type { FastifyInstance } from 'fastify';
import { afterAll } from 'vitest';

import './helpers/live-env.js';
import { enumerateRoutes, runRouteMatrix, type EnumeratedRoute } from './helpers/t0207-route-matrix.js';
import { isMastersLedgerGroupsOrLedgersRoute } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * T-0301 — the masters module's route-surface matrix, part 1 of 4 (rate-limit
 * budget, see `helpers/t0207-route-partitions.ts`'s doc comment on the
 * masters predicates): `ledger-groups` and `ledgers` (10 routes).
 *
 * This is the PERMISSION-KEY layer sweep only (same scope as every other
 * `rbac-matrix-*.test.ts` file — see `helpers/t0207-route-matrix.ts`'s own
 * doc comment: a role that doesn't hold `requiredPermission` must be denied
 * specifically by the permission layer; a role that does must clear it,
 * whatever happens downstream). It does NOT set `X-Company-Id`, so a
 * permission-holder without a usable company scope may still see a
 * downstream `403 COMPANY_REQUIRED` — that is a legitimate, different-code
 * 403 this suite treats as "cleared the permission layer", by design (see
 * `t0207-route-matrix.ts`). The masters-specific "does a role's real-world
 * reachability match the seed" question — including the six-role
 * partner/ca_firm tier gap (open question #34) and genuine `200`/`201`
 * success — is covered separately in `masters-t0301-tier-caveat.test.ts`.
 */

const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const allRoutes = enumerateRoutes(app);
await readyTestApp(app);

afterAll(async () => {
  await app.close();
});

const routes: EnumeratedRoute[] = allRoutes.filter(isMastersLedgerGroupsOrLedgersRoute);

runRouteMatrix({ getApp: () => app, routes });
