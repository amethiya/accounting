import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { demoEmail, DEMO_PASSWORD } from './live-env.js';
import { permissionsForRole, SYSTEM_ROLES } from '../../../src/db/seeds/permission-matrix.js';
import { isKnownPermissionKey } from '../../../src/modules/rbac/rbac.service.js';
/** Registers an `onRoute` hook that records every route as Fastify's boot sequence registers it. Call BEFORE `app.ready()`. */
export function enumerateRoutes(app) {
    const routes = [];
    const seen = new Set();
    app.addHook('onRoute', (routeOptions) => {
        const methods = Array.isArray(routeOptions.method) ? routeOptions.method : [routeOptions.method];
        for (const method of methods) {
            // HEAD is Fastify's automatic mirror of GET (`exposeHeadRoutes`,
            // default on) — not a route anyone declared a permission for
            // independently; testing it would just duplicate the GET case.
            if (method === 'HEAD' || method === 'OPTIONS')
                continue;
            // Only this app's own module surface — `/docs*` is
            // `@fastify/swagger-ui`'s generated UI/spec, not an application module
            // HANDOFF §5.2's permission vocabulary describes; it carries no
            // requiredPermission/public/selfService of its own and would only ever
            // trip the drift guard for a reason unrelated to this ticket.
            if (!routeOptions.url.startsWith('/api/v1'))
                continue;
            const key = `${method} ${routeOptions.url}`;
            if (seen.has(key))
                continue;
            seen.add(key);
            routes.push({
                method,
                url: routeOptions.url,
                config: (routeOptions.config ?? {}),
            });
        }
    });
    return routes;
}
/**
 * Throws (failing the whole suite) for any route that isn't classifiable —
 * this IS the drift protection, see module doc comment above.
 */
export function classifyRoute(route) {
    if (route.config.public === true)
        return { kind: 'public' };
    if (route.config.selfService === true)
        return { kind: 'selfService' };
    if (route.config.requiredPermission) {
        if (!isKnownPermissionKey(route.config.requiredPermission)) {
            throw new Error(`T-0207 drift: ${route.method} ${route.url} declares requiredPermission ` +
                `"${route.config.requiredPermission}", which is not a known permission key in permission-matrix.ts. ` +
                `Either the route has a typo, or the permission matrix needs a new module/action.`);
        }
        return { kind: 'permission', key: route.config.requiredPermission };
    }
    throw new Error(`T-0207 drift: ${route.method} ${route.url} declares none of public/selfService/requiredPermission. ` +
        `Every route must declare exactly one (HANDOFF §5.4, fail-closed by default) — this suite refuses to ` +
        `silently assume "deny everyone" is fine; classify the route explicitly.`);
}
const PERMISSION_DENIED_PREFIX = 'Missing required permission "';
/** A dummy but well-formed value for any `:param` segment — the permission check runs before path/body validation, so this never needs to be real. */
function fillParams(url) {
    return url.replace(/:[A-Za-z0-9_]+/g, '00000000-0000-0000-0000-000000000000');
}
/** Dispatches to the right supertest method — avoids indexing `request(...)` dynamically, which TypeScript can't type as callable. */
function sendRequest(server, method, path) {
    switch (method) {
        case 'GET':
            return request(server).get(path);
        case 'POST':
            return request(server).post(path);
        case 'PATCH':
            return request(server).patch(path);
        case 'PUT':
            return request(server).put(path);
        case 'DELETE':
            return request(server).delete(path);
        default:
            throw new Error(`t0207-route-matrix: unsupported HTTP method "${method}"`);
    }
}
export function runRouteMatrix(opts) {
    const tokenCache = new Map();
    async function login(slug) {
        const res = await request(opts.getApp().server)
            .post('/api/v1/auth/login')
            .send({ email: demoEmail(slug), password: DEMO_PASSWORD });
        if (res.status !== 200)
            throw new Error(`login as demo-${slug} failed: ${res.status} ${JSON.stringify(res.body)}`);
        const token = res.body.accessToken;
        tokenCache.set(slug, token);
        return token;
    }
    async function tokenFor(slug) {
        const cached = tokenCache.get(slug);
        if (cached)
            return cached;
        return login(slug);
    }
    /**
     * T-0207 finding 3 fix — sends an authenticated request as `slug` and
     * transparently recovers from a stale cached token.
     *
     * BooksERP enforces one active session per user (docs/open-questions.md
     * #9). `tokenCache` above holds one access token per demo account for this
     * whole test FILE's lifetime, but the same 16 demo accounts are shared
     * across every T-0207/T-0209 file — vitest's `fileParallelism: false`
     * (vitest.config.ts) already serializes FILE-level scheduling so no two
     * files log in as the same demo user concurrently under normal execution,
     * but relying on that ALONE was judged too fragile a guarantee for 22
     * files sharing 16 accounts (it depends on vitest's scheduling behaviour
     * never changing, and on nothing else — a dev's `vitest --watch`, a
     * differently-configured CI shard, a future test file — ever running a
     * second login for the same slug while this file's cached token is still
     * in use). This is the second, independent line of defense: rather than
     * trusting the cached token is still valid, detect the SPECIFIC failure
     * mode a superseded token produces (`401 SESSION_REVOKED` —
     * `auth.plugin.ts`), discard it, log back in once, and retry the exact
     * same request once before giving up. A real, non-session-related 401
     * (e.g. a genuinely bad token) still fails normally on the retry.
     */
    async function requestAs(slug, method, path) {
        const server = opts.getApp().server;
        const token = await tokenFor(slug);
        const res = await sendRequest(server, method, path).set('Authorization', `Bearer ${token}`);
        const isStaleSession = res.status === 401 && res.body?.error?.code === 'SESSION_REVOKED';
        if (!isStaleSession)
            return res;
        tokenCache.delete(slug);
        const freshToken = await login(slug);
        return sendRequest(server, method, path).set('Authorization', `Bearer ${freshToken}`);
    }
    for (const route of opts.routes) {
        const classification = classifyRoute(route);
        const path = fillParams(route.url);
        if (classification.kind === 'public') {
            it(`${route.method} ${route.url} — public: reachable with no Authorization header`, async () => {
                const res = await sendRequest(opts.getApp().server, route.method, path);
                expect(res.status, `public route must not be blocked by auth/rbac`).not.toBe(401);
                expect(res.status).not.toBe(403);
            });
            continue;
        }
        if (classification.kind === 'selfService') {
            // `selfService` (rbac.plugin.ts) is role-INVARIANT by construction — it
            // checks only `request.auth` is set, never the caller's role or
            // permissions — so sweeping all 16 roles per selfService route would
            // exercise the exact same branch 16 times over for no extra signal.
            // Instead: every enumerated selfService route gets a cheap, universal
            // pair of checks (no per-role login needed for the first one, and one
            // shared cached login for the second) — proportionate to what's
            // actually role-dependent here, and still touches every selfService
            // route the live app registers, satisfying "every module's routes".
            //
            // `GET /events` is excluded from the second (authenticated) check: it
            // hijacks the reply into a long-lived SSE stream once auth passes
            // (auth.controller.ts's `streamEvents`), so a normal HTTP client would
            // hang waiting for a response that is never sent by design — the
            // UNAUTHENTICATED check below still exercises it safely, since a
            // missing/invalid token returns a normal `401` before the hijack.
            // `POST /auth/logout` is likewise excluded from the second check: it
            // revokes the caller's session, which would invalidate this route
            // matrix's own cached token for whichever role logs out.
            it(`${route.method} ${route.url} — selfService: unauthenticated is 401, not 403`, async () => {
                const res = await sendRequest(opts.getApp().server, route.method, path);
                expect(res.status).toBe(401);
            });
            if (route.url !== '/api/v1/events' && route.url !== '/api/v1/auth/logout') {
                it(`${route.method} ${route.url} — selfService: an authenticated caller is reachable regardless of role`, async () => {
                    const res = await requestAs('business-owner', route.method, path);
                    expect(res.status, `selfService route must not 403 for an authenticated caller`).not.toBe(403);
                });
            }
            continue;
        }
        const key = classification.key;
        describe(`T-0207 matrix — ${route.method} ${route.url} (requiredPermission: ${key})`, () => {
            it.each(SYSTEM_ROLES.map((r) => [r.slug, r.name]))('%s (%s)', async (slug) => {
                const holdsKey = permissionsForRole(slug).includes(key);
                const res = await requestAs(slug, route.method, path);
                const deniedByPermissionLayer = res.status === 403 && typeof res.body?.error?.message === 'string' && res.body.error.message.startsWith(PERMISSION_DENIED_PREFIX);
                if (!holdsKey) {
                    expect(deniedByPermissionLayer, `${slug} does not hold "${key}" and must be denied by the permission layer specifically; got ${res.status} ${JSON.stringify(res.body)}`).toBe(true);
                }
                else {
                    // T-0207 finding 2 fix: `deniedByPermissionLayer === false` alone was
                    // too weak — it only rules out THIS EXACT denial shape (403 + the
                    // literal "Missing required permission" message), so a
                    // `401 SESSION_REVOKED`, a `404`, a `400`, or even an unrelated `500`
                    // all satisfied it just as well as a genuine pass. A holder must be
                    // demonstrably PAST the auth/permission layer:
                    //
                    //   - never a 401 — an authenticated holder should never be treated
                    //     as unauthenticated (this is exactly the shape a stale/revoked
                    //     token masquerading as "passed" takes).
                    //   - never a 5xx — a server error must never be mistaken for
                    //     "cleared the gate".
                    //   - never a 403 whose `error.code` is rbac.plugin's own generic
                    //     `FORBIDDEN` — that code is EVERY shape rbac.plugin.ts itself
                    //     produces (missing requiredPermission declaration, unknown
                    //     key, or the "Missing required permission" denial), so this
                    //     catches the whole family, not just the one exact message
                    //     `deniedByPermissionLayer` already checks above.
                    //
                    // A 403 with a DIFFERENT, domain-specific code (`COMPANY_FORBIDDEN`
                    // from tenancy containment, for instance) is explicitly NOT an
                    // auth/permission-layer rejection — it is exactly the "may still
                    // fail downstream for an unrelated reason (containment, a dummy
                    // path id not existing)" case the module doc comment above already
                    // calls out of scope, and this suite still does not care which. A
                    // 2xx or a legitimate 4xx from business logic (400/404/409/...) is
                    // likewise fine.
                    expect(deniedByPermissionLayer, `${slug} holds "${key}" and must clear the permission layer (may still fail downstream for an unrelated reason); got ${res.status} ${JSON.stringify(res.body)}`).toBe(false);
                    expect(res.status, `${slug} holds "${key}" and must not be rejected as unauthenticated; got 401 ${JSON.stringify(res.body)}`).not.toBe(401);
                    const deniedByAuthLayerGenerically = res.status === 403 && res.body?.error?.code === 'FORBIDDEN';
                    expect(deniedByAuthLayerGenerically, `${slug} holds "${key}" and must not be denied by rbac.plugin's generic FORBIDDEN family (a domain-specific 403 like COMPANY_FORBIDDEN is fine — this is specifically about the auth/permission layer); got ${res.status} ${JSON.stringify(res.body)}`).toBe(false);
                    expect(res.status < 500, `${slug} holds "${key}" and got a server error (${res.status}) — an unrelated 5xx must not be mistaken for "passed the permission layer"; body: ${JSON.stringify(res.body)}`).toBe(true);
                }
            });
        });
    }
}
//# sourceMappingURL=t0207-route-matrix.js.map