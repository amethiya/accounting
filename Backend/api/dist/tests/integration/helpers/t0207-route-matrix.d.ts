import type { FastifyInstance } from 'fastify';
/**
 * T-0207 — the real RBAC matrix, built by introspecting the LIVE Fastify
 * instance (never a hand-kept route list — HANDOFF §5.4's own mandate for
 * this suite) and checked against the seed (`permission-matrix.ts`), the
 * single source of truth `rbac.plugin.ts` itself enforces against.
 *
 * ## What "reachable" means here
 *
 * The full containment layer underneath a held permission key is the
 * tenancy module's own concern, already covered exhaustively by
 * `tenancy-t0209-*.test.ts` for every T-0209 route. This suite tests the
 * PERMISSION-KEY layer alone, decoupled from whatever a route's handler does
 * afterward — which is what lets it enumerate and check the ENTIRE route
 * surface (every module, not just tenancy) generically, without needing a
 * real, valid resource/body per route:
 *
 *   - A role that does NOT hold the route's key must get exactly the
 *     permission layer's own denial: `403` with the exact message
 *     `rbac.plugin.ts` produces (`Missing required permission "<key>".`).
 *     This is unambiguous — `rbac.plugin`'s `onRequest` hook runs before
 *     any handler, containment check, or body/param validation, so a
 *     non-holder is guaranteed to see exactly this response regardless of
 *     what garbage path params/body this suite sends.
 *   - A role that DOES hold the key must NOT receive that specific denial —
 *     it may still fail for an unrelated reason (containment, a dummy path
 *     id not existing, a malformed body) once past the permission gate, and
 *     this suite does not care which; that is deliberately out of scope
 *     here (see the module doc comment above).
 *
 * ## Fail-closed drift protection
 *
 * `classifyRoute` below is the "does the suite know how to test this route"
 * gate. A route must declare exactly one of `public` / `selfService` / a
 * KNOWN `requiredPermission` key — anything else (no classification at all,
 * or a typo'd/unknown permission key) throws immediately, failing the whole
 * suite loudly rather than silently trusting the app's own fail-closed
 * behaviour to make the test pass by accident. See
 * `tests/rbac-matrix-drift.test.ts` for the one-off proof that this actually
 * fires on an unclassified route.
 */
export interface EnumeratedRoute {
    method: string;
    url: string;
    config: {
        requiredPermission?: string;
        public?: boolean;
        selfService?: boolean;
    };
}
/** Registers an `onRoute` hook that records every route as Fastify's boot sequence registers it. Call BEFORE `app.ready()`. */
export declare function enumerateRoutes(app: FastifyInstance): EnumeratedRoute[];
export type Classification = {
    kind: 'public';
} | {
    kind: 'selfService';
} | {
    kind: 'permission';
    key: string;
};
/**
 * Throws (failing the whole suite) for any route that isn't classifiable —
 * this IS the drift protection, see module doc comment above.
 */
export declare function classifyRoute(route: EnumeratedRoute): Classification;
export declare function runRouteMatrix(opts: {
    getApp: () => FastifyInstance;
    routes: EnumeratedRoute[];
}): void;
