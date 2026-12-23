import type { FastifyPluginAsync } from 'fastify';
import fp from 'fastify-plugin';

import { permissionScopeOf } from '../common/context.js';
import { AppError } from '../common/errors.js';
import { SUPPORT_VIEW_KEYS } from '../db/seeds/permission-matrix.js';
import { getEffectivePermissions, getRequestPermissions, holdsKeyInAnyScope, isKnownPermissionKey } from '../modules/rbac/rbac.service.js';
import { recordSupportView } from '../modules/support-access/support-access.service.js';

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
export const rbacPlugin: FastifyPluginAsync = fp(async (app) => {
  // T-0601 D7: fail at boot, not at request time, for a misdeclared route.
  app.addHook('onRoute', (routeOptions) => {
    const config = routeOptions.config as { scopeIndependent?: boolean; requiredPermission?: string } | undefined;
    if (config?.scopeIndependent === true && !config.requiredPermission) {
      throw new Error(
        `Route ${String(routeOptions.method)} ${routeOptions.url} declares scopeIndependent without a requiredPermission.`,
      );
    }
  });

  app.addHook('onRequest', async (request) => {
    const config = request.routeOptions.config;

    if (config.public === true) {
      return;
    }

    if (config.selfService === true) {
      if (!request.auth) {
        throw new AppError('AUTH_REQUIRED');
      }
      return;
    }

    const requiredPermission = config.requiredPermission;

    if (!requiredPermission) {
      throw new AppError('RBAC_ROUTE_UNDECLARED');
    }

    if (!isKnownPermissionKey(requiredPermission)) {
      throw new AppError('RBAC_PERMISSION_UNKNOWN', { permission: requiredPermission });
    }

    if (!request.auth) {
      throw new AppError('AUTH_REQUIRED');
    }

    if (!request.tenancy) {
      // Defensive: tenancy.plugin should already have set this for every
      // non-public route. If it hasn't, fail closed rather than guess a scope.
      throw new AppError('TENANCY_SCOPE_REQUIRED');
    }

    if (config.scopeIndependent === true) {
      if (!(await holdsKeyInAnyScope(request.auth.userId, requiredPermission))) {
        throw new AppError('RBAC_PERMISSION_MISSING', { permission: requiredPermission });
      }
      return;
    }

    const { supportAccess } = request.tenancy;
    // M46: an approved support window opens reads only. For anything else the caller has their own role and no more.
    const reading = request.method === 'GET' || request.method === 'HEAD';
    const permissionScope = permissionScopeOf(request.tenancy);
    const effective =
      supportAccess && reading
        ? await getRequestPermissions(request.auth.userId, request.tenancy)
        : await getEffectivePermissions(request.auth.userId, permissionScope.scopeType, permissionScope.scopeId);

    if (!effective.includes(requiredPermission)) {
      throw new AppError('RBAC_PERMISSION_MISSING', { permission: requiredPermission });
    }

    if (supportAccess && reading && request.pg && (SUPPORT_VIEW_KEYS as readonly string[]).includes(requiredPermission)) {
      await recordSupportView(request.pg, supportAccess.id, request.tenancy.companyId as string, request.url, {
        userId: request.auth.userId,
        ip: request.ip,
        requestId: request.id,
      });
    }
  });
});
