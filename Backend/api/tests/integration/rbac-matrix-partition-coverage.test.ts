import type { FastifyInstance } from 'fastify';
import { afterAll, describe, expect, it } from 'vitest';

// See helpers/live-env.ts's doc comment — imported first, for its side
// effect, before the dynamic import() of src/app.js below.
import './helpers/live-env.js';
import { enumerateRoutes, type EnumeratedRoute } from './helpers/t0207-route-matrix.js';
import { ALL_ROUTE_PARTITIONS } from './helpers/t0207-route-partitions.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * T-0207 finding 1 fix — proves the eight `rbac-matrix-*.test.ts` files'
 * route-surface partitions actually cover the WHOLE live route table, with
 * no gaps and no overlaps.
 *
 * Before this suite existed, each of the eight matrix files independently
 * hand-filtered `enumerateRoutes(app)` down to "the slice it owns," but
 * nothing ever checked that the eight filters' UNION was the full route set.
 * Reviewer proved the hole directly: they registered a brand-new
 * `tenancy.routes.ts` endpoint with no `config` at all (so `rbac.plugin.ts`
 * would deny everyone, but with the WRONG denial shape — or, if a real bug
 * ever gave it a permission key by accident, it could clear the gate
 * entirely) and every existing matrix file, run three times, stayed green —
 * a route with zero enforced coverage went completely unnoticed because no
 * partition filter happened to match it, so no `runRouteMatrix` ever ran a
 * single assertion against it.
 *
 * This suite is the fix: it enumerates the SAME live route table the eight
 * matrix files enumerate, applies all eight shared predicates from
 * `helpers/t0207-route-partitions.ts`, and asserts every single route is
 * claimed by EXACTLY one partition:
 *   - zero matches -> a new/renamed route nobody's matrix file owns yet —
 *     it would otherwise run zero RBAC assertions, silently.
 *   - two-or-more matches -> two matrix files are both (redundantly, and
 *     confusingly) exercising the same route — usually a sign one of them
 *     needs narrowing after a route was renamed.
 *
 * Both failure modes throw loudly, per-route, with the exact method/url and
 * which partition(s) matched — the same fail-closed posture
 * `classifyRoute` already gives a route with no declared permission.
 */

const { buildApp } = await import('../../src/app.js');
const app: FastifyInstance = buildApp();
const allRoutes: EnumeratedRoute[] = enumerateRoutes(app);
await readyTestApp(app);

afterAll(async () => {
  await app.close();
});

describe('T-0207 matrix — partition coverage (every enumerated route is claimed by exactly one matrix file)', () => {
  it('the live app actually registered at least one route (sanity — a broken enumeration would make every case below vacuously pass)', () => {
    expect(allRoutes.length).toBeGreaterThan(20);
  });

  it.each(allRoutes.map((r) => [`${r.method} ${r.url}`, r] as const))('%s is claimed by exactly one partition', (_label, route) => {
    const claims = ALL_ROUTE_PARTITIONS.filter((p) => p.predicate(route));
    const claimNames = claims.map((c) => c.name);
    expect(
      claims.length,
      claims.length === 0
        ? `${route.method} ${route.url} is not claimed by ANY of the eight rbac-matrix-*.test.ts partitions — it is ` +
            `running zero RBAC assertions. Add it to the matrix file that owns its module (or add a new partition to ` +
            `helpers/t0207-route-partitions.ts and a matching matrix file).`
        : `${route.method} ${route.url} is claimed by ${claims.length} partitions (${claimNames.join(', ')}) — it should ` +
            `be claimed by exactly one. Narrow the overlapping predicate(s) in helpers/t0207-route-partitions.ts.`,
    ).toBe(1);
  });
});
