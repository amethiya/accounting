import { requireAuditWriter } from './rbac.audit.js';
import { buildCacheKey, invalidateAllCacheForUser, invalidateCacheKey, readEffectivePermissionsCache, writeEffectivePermissionsCache, } from './rbac.cache.js';
import * as rbacRepository from './rbac.repository.js';
import { afterCommit } from '../../common/after-commit.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { allPermissionKeys } from '../../db/seeds/permission-matrix.js';
const KNOWN_PERMISSION_KEYS = new Set(allPermissionKeys());
/** Used by rbac.plugin.ts to deny an unrecognised permission key before ever checking who the caller is. */
export function isKnownPermissionKey(key) {
    return KNOWN_PERMISSION_KEYS.has(key);
}
export async function listPermissions() {
    return rbacRepository.listPermissions();
}
export async function listRoles() {
    return rbacRepository.listRoles();
}
export async function getRoleWithPermissions(roleId) {
    const role = await rbacRepository.getRoleById(roleId);
    if (!role) {
        throw new AppError('RBAC_ROLE_NOT_FOUND');
    }
    const permissions = await rbacRepository.getRolePermissionKeys(roleId);
    return { ...role, permissions };
}
/**
 * The scope that OWNS a role, whose administrators may edit it (T-0708). A role
 * carries `partnerId` only, never a scope id: a partner-owned role belongs to
 * that partner, every other (platform-owned) role belongs to platform. A
 * company or firm administrator therefore never owns a role and can never edit one.
 */
function owningScopeOf(role) {
    return role.partnerId ? { scopeType: 'partner', scopeId: role.partnerId } : { scopeType: 'platform', scopeId: null };
}
/**
 * Replaces a non-system role's permission set outright (the caller sends the
 * full desired set, not a delta). System roles are clonable but never
 * editable (HANDOFF §5.3, T-0203 scope) — rejected as a CONFLICT, not a 403,
 * because the request is well-formed and well-authorised, it just can't be
 * applied to this particular role.
 *
 * T-0708 containment, all on the request client inside the request transaction:
 *   1. the role row and all of its assignments are locked FOR UPDATE;
 *   2. the caller needs `roles.edit` in their authority AT THE ROLE'S OWNING
 *      SCOPE (exact scope, never the acting scope the route gate looked at);
 *   3. the new key set must be a subset of that authority (no escalation);
 *   4. dropping `users.edit` must not leave any scope that holds this role
 *      without an administrator;
 *   5. the cache is cleared after COMMIT and the audit row commits with the change.
 */
export async function updateRolePermissions(client, roleId, permissionKeys, actor) {
    if (!actor.userId) {
        throw new AppError('RBAC_ACTOR_REQUIRED');
    }
    const role = await rbacRepository.lockRoleById(client, roleId);
    if (!role) {
        throw new AppError('RBAC_ROLE_NOT_FOUND');
    }
    if (role.isSystem) {
        throw new AppError('RBAC_SYSTEM_ROLE_NOT_EDITABLE', { role: role.slug });
    }
    const authority = await rbacRepository.authorityKeys(client, actor.userId, owningScopeOf(role).scopeType, owningScopeOf(role).scopeId);
    if (!authority.has('roles.edit')) {
        throw new AppError('RBAC_AUTHORITY_MISSING', { key: 'roles.edit' });
    }
    const desired = [...new Set(permissionKeys)];
    if (desired.some((key) => !authority.has(key))) {
        throw new AppError('RBAC_ROLE_EXCEEDS_GRANTOR', { role: role.slug });
    }
    const assignments = await rbacRepository.lockAssignmentsOfRole(client, roleId);
    const currentKeys = await rbacRepository.getRolePermissionKeysTx(client, roleId);
    if (currentKeys.includes(ADMINISTRATOR_KEY) && !desired.includes(ADMINISTRATOR_KEY)) {
        // Every scope holding this role loses its administrators drawn from it.
        const seen = new Set();
        for (const held of assignments) {
            const id = `${held.scopeType}:${held.scopeId ?? ''}`;
            if (seen.has(id))
                continue;
            seen.add(id);
            const ownIds = await rbacRepository.assignmentIdsOfRoleAt(client, roleId, held.scopeType, held.scopeId);
            await assertKeepsAdministrator(client, { scopeType: held.scopeType, scopeId: held.scopeId }, { removeAssignmentIds: ownIds });
        }
    }
    // Route-level schema validation already rejected any key outside the
    // matrix (rbac.schema.ts), so every key here resolves to a permission id.
    const permissionIds = await rbacRepository.getPermissionIdsByKeysTx(client, desired);
    await rbacRepository.replaceRolePermissionsTx(client, roleId, permissionIds);
    invalidateCacheForScopesAfterCommit(client, assignments);
    await auditInRequest(client, {
        action: AUDIT_ACTIONS.ROLE_PERMISSIONS_CHANGED,
        scopeType: role.scopeType,
        scopeId: null,
        entityType: 'role',
        entityId: roleId,
        summary: { roleSlug: role.slug, permissionKeys: desired },
    }, actor);
    return { ...role, permissions: [...desired].sort() };
}
/**
 * T-0708 — the audit row commits or rolls back with the change it describes
 * (same request transaction). A foreign `companyId` (a company other than the
 * request's active one) needs the cross-scope writer; the caller's authority
 * over that scope was already proven by `assertCanManageRoleAt`.
 */
async function auditInRequest(client, event, actor) {
    const writer = requireAuditWriter();
    if (event.companyId) {
        await writer.recordOnAcrossScopes(client, event, actor);
    }
    else {
        await writer.recordOn(client, event, actor);
    }
}
/** T-0701 D5: the key that marks a user administrator of a scope. */
const ADMINISTRATOR_KEY = 'users.edit';
/**
 * T-0701 D3/D6 — the one check every "grant or remove a role" path calls.
 * The actor's authority at EXACTLY `scope` (D1) must contain `managingKey`
 * and every key of `role` (no escalation). Runs on the request client, inside
 * the request transaction. Fails closed: no authority means a 403.
 */
export async function assertCanManageRoleAt(client, actorUserId, scope, role, managingKey) {
    const authority = await rbacRepository.authorityKeys(client, actorUserId, scope.scopeType, scope.scopeId);
    if (!authority.has(managingKey)) {
        throw new AppError('RBAC_AUTHORITY_MISSING', { key: managingKey });
    }
    const roleKeys = await rbacRepository.getRolePermissionKeysTx(client, role.id);
    if (roleKeys.some((key) => !authority.has(key))) {
        throw new AppError('RBAC_ROLE_EXCEEDS_GRANTOR', { role: role.slug });
    }
}
/**
 * T-0701 D5/D6 — after `change`, `scope` must still have at least one user
 * holding `users.edit` at exactly that scope, else 409. Locks the scope's
 * administrator rows (FOR UPDATE) so concurrent demotions serialise.
 */
export async function assertKeepsAdministrator(client, scope, change) {
    const remaining = await rbacRepository.countAdministrators(client, scope.scopeType, scope.scopeId, change.removeAssignmentIds);
    if (remaining < 1) {
        throw new AppError('RBAC_LAST_ADMINISTRATOR');
    }
}
export async function assignRole(client, userId, input, actor, 
/** T-0702: the members API manages with `users.edit`; the legacy rbac route keeps `roles.edit`. */
managingKey = 'roles.edit') {
    const role = await rbacRepository.getRoleById(input.roleId);
    if (!role) {
        throw new AppError('RBAC_ROLE_NOT_FOUND');
    }
    // B1 fix — a proven privilege-escalation chain: `input.scopeType`/`scopeId`
    // used to be trusted straight from the request body. Two independent
    // checks now gate every assignment:
    //   1. the role's OWN scope must match the scope it is being assigned
    //      into (a company-scoped role can never be granted "at" platform
    //      scope, and vice versa);
    //   2. (T-0701) the actor's authority AT that exact scope must include the
    //      managing key and every key of the role (assertCanManageRoleAt),
    //      resolved from the actor's real DB assignments, never from anything
    //      client-supplied.
    if (role.scopeType !== input.scopeType) {
        throw new AppError('RBAC_ROLE_SCOPE_MISMATCH', { role: role.slug, roleScope: role.scopeType, requestedScope: input.scopeType });
    }
    if (!actor.userId) {
        throw new AppError('RBAC_ACTOR_REQUIRED');
    }
    await rbacRepository.shareLockRole(client, role.id);
    await assertCanManageRoleAt(client, actor.userId, { scopeType: input.scopeType, scopeId: input.scopeId }, role, managingKey);
    const existing = await rbacRepository.findAssignment(client, userId, input.roleId, input.scopeType, input.scopeId);
    if (existing) {
        throw new AppError('RBAC_ROLE_ALREADY_ASSIGNED');
    }
    const assignment = await rbacRepository.insertAssignment(client, {
        userId,
        roleId: input.roleId,
        scopeType: input.scopeType,
        scopeId: input.scopeId,
        createdBy: actor.userId ?? null,
    });
    // A platform-scoped grant contributes permissions to every scope this user
    // might query under (reachableScopeCondition, rbac.repository.ts) — a
    // single-key invalidation would leave every other cached scope stale for
    // up to CACHE_TTL_SECONDS. Non-platform grants only ever affect their own
    // exact scope key.
    // T-0708: cleared only after COMMIT, never before (see common/after-commit.ts).
    invalidateCacheForScopesAfterCommit(client, [{ userId, scopeType: input.scopeType, scopeId: input.scopeId }]);
    await auditInRequest(client, {
        action: AUDIT_ACTIONS.ROLE_ASSIGNED,
        scopeType: input.scopeType,
        scopeId: input.scopeId,
        companyId: input.scopeType === 'company' ? input.scopeId : null,
        entityType: 'user_role_assignment',
        entityId: assignment.id,
        summary: { userId, roleId: input.roleId, roleSlug: role.slug },
    }, actor);
    return assignment;
}
export async function revokeAssignment(client, userId, assignmentId, actor, 
/** T-0702: see assignRole. */
managingKey = 'roles.edit') {
    const assignment = await rbacRepository.getAssignmentById(client, assignmentId);
    if (!assignment || assignment.userId !== userId) {
        throw new AppError('RBAC_ASSIGNMENT_NOT_FOUND');
    }
    if (!actor.userId) {
        throw new AppError('RBAC_ACTOR_REQUIRED');
    }
    const role = await rbacRepository.getRoleById(assignment.roleId);
    if (!role) {
        throw new AppError('RBAC_ROLE_NOT_FOUND');
    }
    // T-0701 D4/D5: authority at the assignment's own scope, then the
    // last-administrator guard (only relevant when the role carries users.edit).
    const scope = { scopeType: assignment.scopeType, scopeId: assignment.scopeId };
    await rbacRepository.shareLockRole(client, role.id);
    await assertCanManageRoleAt(client, actor.userId, scope, role, managingKey);
    const roleKeys = await rbacRepository.getRolePermissionKeysTx(client, role.id);
    if (roleKeys.includes(ADMINISTRATOR_KEY)) {
        await assertKeepsAdministrator(client, scope, { removeAssignmentIds: [assignmentId] });
    }
    await rbacRepository.deleteAssignment(client, assignmentId);
    // Same reasoning as assignRole above: a revoked platform-scoped assignment
    // stops contributing to every scope the user might query under, not just
    // the platform key, so every cached scope for this user must go stale
    // immediately rather than wait out CACHE_TTL_SECONDS.
    invalidateCacheForScopesAfterCommit(client, [{ userId, scopeType: assignment.scopeType, scopeId: assignment.scopeId }]);
    await auditInRequest(client, {
        action: AUDIT_ACTIONS.ROLE_REVOKED,
        scopeType: assignment.scopeType,
        scopeId: assignment.scopeId,
        companyId: assignment.scopeType === 'company' ? assignment.scopeId : null,
        entityType: 'user_role_assignment',
        entityId: assignmentId,
        summary: { userId, roleId: assignment.roleId },
    }, actor);
}
/** Every assignment at exactly `scope` (optionally one user's), with role names and keys. */
export async function listAssignmentsAt(client, scope, userId) {
    return rbacRepository.listAssignmentsAt(client, scope.scopeType, scope.scopeId, userId);
}
/**
 * One user's assignments at exactly `scope`, locked FOR UPDATE (id order). Every
 * members mutation starts here so two concurrent changes to one person serialise
 * before T-0701's checks read anything.
 */
export async function lockMemberAssignments(client, userId, scope) {
    return rbacRepository.lockAssignmentsAt(client, userId, scope.scopeType, scope.scopeId);
}
/** Roles by id (missing ids are absent from the result). Roles carry no tenant data. */
export async function getRolesByIds(client, roleIds) {
    return rbacRepository.getRolesByIdsTx(client, roleIds);
}
/**
 * T-0702 D10: every role that exists for `scope`'s type (platform-owned, plus
 * custom roles owned by `partnerId`), each flagged with whether THIS actor could
 * grant it right now: their authority at exactly `scope` (T-0701 D1) must hold
 * `users.edit` and every key of the role. Same rule as `assertCanManageRoleAt`,
 * evaluated for display; the mutation paths still run the real check.
 */
export async function listAssignableRolesAt(client, actorUserId, scope, partnerId) {
    const authority = await rbacRepository.authorityKeys(client, actorUserId, scope.scopeType, scope.scopeId);
    const found = await rbacRepository.listRolesForScopeType(client, scope.scopeType, partnerId);
    const canManage = authority.has(ADMINISTRATOR_KEY);
    return found.map(({ role, permissionKeys }) => ({
        role,
        assignable: canManage && permissionKeys.every((key) => authority.has(key)),
    }));
}
/**
 * T-0601 D7: whether the caller holds `key` in at least one of their
 * assignment scopes. Used only by `scopeIndependent` routes (rbac.plugin.ts).
 */
export async function holdsKeyInAnyScope(userId, key) {
    return rbacRepository.holdsKeyInAnyScope(userId, key);
}
/** The distinct scopes the user holds a role in (exact, unexpanded). Used by tenancy discovery (T-0601). */
export async function listMyScopes(userId) {
    return rbacRepository.listDistinctAssignmentScopes(userId);
}
/**
 * Every scope the user holds a role in. Used by auth.service.ts at login to
 * resolve a default acting scope for a single-scope user, without auth
 * reaching into rbac's repository directly (HANDOFF §3.1) — sessions and
 * role assignments are different modules' tables.
 */
export async function listMyAssignments(userId) {
    return rbacRepository.listAssignmentsForUser(userId);
}
/**
 * The permission set the plugin (and the effective-permissions endpoint)
 * actually check against — cache-aside over Postgres, per HANDOFF §5.4.
 * Exact-scope since T-0601 D4: no platform union (see rbac.repository.ts).
 */
export async function getEffectivePermissions(userId, scopeType, scopeId) {
    const cacheKey = buildCacheKey(userId, scopeType, scopeId);
    const cached = await readEffectivePermissionsCache(cacheKey);
    if (cached) {
        return cached;
    }
    const keys = await rbacRepository.getEffectivePermissionKeys(userId, scopeType, scopeId);
    await writeEffectivePermissionsCache(cacheKey, keys);
    return keys;
}
/**
 * `GET /users/:userId/effective-permissions` (B3 fix). The route used to gate
 * this on nothing but the caller holding `roles.view` in *their own* acting
 * scope — never checking that the target user/scope was actually one the
 * caller could see, which let any caller with `roles.view` read any other
 * user's permission set in any scope. Applies the same reachability rule as
 * B1's `assignRole` fix: `scopeType`/`scopeId` being inspected must be
 * reachable from the caller's own real assignments (platform reaches
 * everywhere; otherwise the caller must hold that exact scope themselves).
 */
export async function getEffectivePermissionsForCaller(actorUserId, targetUserId, scopeType, scopeId) {
    const reachable = await rbacRepository.hasReachableScope(actorUserId, scopeType, scopeId);
    if (!reachable) {
        throw new AppError('RBAC_VIEW_SCOPE_NOT_HELD');
    }
    return getEffectivePermissions(targetUserId, scopeType, scopeId);
}
/**
 * Whether `userId` genuinely reaches `scopeType`/`scopeId` — a platform-scoped
 * assignment reaches every scope, otherwise the caller must hold an
 * assignment matching this exact scope. A thin wrapper over
 * `rbacRepository.hasReachableScope` so that other modules never import
 * `rbac.repository.ts` directly (HANDOFF §3.1/§9.12): `tenancy.service.ts`
 * (T-0209) calls this for every partner/CA-firm/membership containment check
 * instead of reaching into rbac's own data layer, the same way
 * `assignRole`/`getEffectivePermissionsForCaller` above already use the
 * underlying check for rbac's own cross-user operations.
 *
 * This is never sufficient on its own — the caller must still hold the
 * route's declared permission key too (checked separately by
 * `getEffectivePermissions`/`rbac.plugin.ts`). A permission key is necessary,
 * never sufficient, for acting on a specific target scope.
 */
export async function callerReachesScope(userId, scopeType, scopeId) {
    return rbacRepository.hasReachableScope(userId, scopeType, scopeId);
}
/**
 * Every partner id `userId` genuinely reaches — `{ all: true }` for a
 * platform-scoped assignment, otherwise the distinct partner ids their real
 * `partner`-scope assignments name. A thin wrapper over
 * `rbacRepository.reachablePartnerIds`, kept in this module for the same
 * HANDOFF §3.1/§9.12 reason `callerReachesScope` is: `tenancy.service.ts`
 * must not import `rbac.repository.ts` directly. Used by `listPartners`
 * (T-0209 finding 2) to filter the partner list by actual reachability
 * rather than the caller's currently *acting* scope, which under-returns for
 * a caller whose acting scope differs from everything their assignments
 * reach (a Partner Admin who also holds a company assignment resolves to a
 * neutral acting scope via `mySingleAssignment`; a platform-scope holder
 * acting in company scope via `X-Company-Id` resolves to company acting
 * scope) even though `GET /partners/:id` — which already goes through
 * `callerReachesScope` — would return `200` for the very same partner.
 */
export async function callerReachablePartnerIds(userId) {
    return rbacRepository.reachablePartnerIds(userId);
}
/**
 * Registers the cache clearing for every (user, scope) whose permission set a
 * change affects, to run AFTER the request transaction commits (T-0708). A
 * platform-scoped grant contributes to every cached scope of that user
 * (HANDOFF §5.4, same reasoning as before T-0708), so it clears all of the
 * user's keys; any other scope clears its own exact key.
 */
function invalidateCacheForScopesAfterCommit(client, scopes) {
    const unique = [...new Map(scopes.map((scope) => [`${scope.userId}:${scope.scopeType}:${scope.scopeId ?? ''}`, scope])).values()];
    afterCommit(client, async () => {
        await Promise.all(unique.map((scope) => scope.scopeType === 'platform'
            ? invalidateAllCacheForUser(scope.userId)
            : invalidateCacheKey(buildCacheKey(scope.userId, scope.scopeType, scope.scopeId))));
    });
}
//# sourceMappingURL=rbac.service.js.map