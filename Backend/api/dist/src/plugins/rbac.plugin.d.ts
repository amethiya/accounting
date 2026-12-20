import type { FastifyPluginAsync } from 'fastify';
/**
 * Fail-closed permission enforcement on every route (HANDOFF §5.4, T-0203).
 *
 * Must be registered AFTER auth.plugin (sets `request.auth`) and
 * tenancy.plugin (sets `request.tenancy`) — see common/context.ts for the
 * order those two run in and what each attaches.
 *
 * A route is checked against `context.config` (`common/context.ts`
 * `RouteAuthConfig`):
 *   - `public: true`               → skipped entirely, no auth/tenancy needed
 *   - `selfService: true`          → only `request.auth` is required (see
 *                                    context.ts's doc comment on this flag
 *                                    for why some routes cannot be modelled
 *                                    as a `<module>.<action>` permission)
 *   - `requiredPermission: 'x.y'`  → must be a known key, held by the
 *                                    caller's effective set for the scope
 *                                    their request is acting in
 *   - `scopeIndependent: true`     → (T-0601 D7, only with `requiredPermission`)
 *                                    passes when the caller holds the key in at
 *                                    least one of their assignment scopes; the
 *                                    service then checks each target's own `via`
 *                                    set. Declaring it without a
 *                                    `requiredPermission` throws at registration.
 *   - none of the above declared   → DENIED
 *
 * The scope a request's permissions are resolved against is the admitting
 * assignment (`tenancy.via`) for a company request, else the acting scope
 * (T-0601 D4: exact scope, never a union).
 *
 * There is deliberately no "allow by default" fallback of any kind —
 * HANDOFF §9.2 forbids bypassing RBAC even temporarily, including in
 * development.
 */
export declare const rbacPlugin: FastifyPluginAsync;
