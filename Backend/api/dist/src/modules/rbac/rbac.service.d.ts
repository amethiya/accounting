import type { PoolClient } from 'pg';
import type { AssignmentRow, PermissionRow, RoleRow } from './rbac.repository.js';
import type { ScopeType } from '../../common/context.js';
import { type PermissionKey } from '../../db/seeds/permission-matrix.js';
/**
 * All rbac business logic (HANDOFF §3.1): fail-closed checking lives in
 * plugins/rbac.plugin.ts and calls `getEffectivePermissions` below; every
 * mutation here invalidates the cache immediately and writes an audit entry.
 */
export type Actor = {
    userId?: string;
    ip?: string;
    requestId?: string;
};
/** Used by rbac.plugin.ts to deny an unrecognised permission key before ever checking who the caller is. */
export declare function isKnownPermissionKey(key: string): key is PermissionKey;
export interface RoleWithPermissions extends RoleRow {
    permissions: PermissionKey[];
}
export declare function listPermissions(): Promise<PermissionRow[]>;
export declare function listRoles(): Promise<RoleRow[]>;
export declare function getRoleWithPermissions(roleId: string): Promise<RoleWithPermissions>;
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
export declare function updateRolePermissions(client: PoolClient, roleId: string, permissionKeys: PermissionKey[], actor: Actor): Promise<RoleWithPermissions>;
export interface ScopeRef {
    scopeType: ScopeType;
    scopeId: string | null;
}
/**
 * T-0701 D3/D6 — the one check every "grant or remove a role" path calls.
 * The actor's authority at EXACTLY `scope` (D1) must contain `managingKey`
 * and every key of `role` (no escalation). Runs on the request client, inside
 * the request transaction. Fails closed: no authority means a 403.
 */
export declare function assertCanManageRoleAt(client: PoolClient, actorUserId: string, scope: ScopeRef, role: RoleRow, managingKey: PermissionKey): Promise<void>;
/**
 * T-0701 D5/D6 — after `change`, `scope` must still have at least one user
 * holding `users.edit` at exactly that scope, else 409. Locks the scope's
 * administrator rows (FOR UPDATE) so concurrent demotions serialise.
 */
export declare function assertKeepsAdministrator(client: PoolClient, scope: ScopeRef, change: {
    removeAssignmentIds: string[];
}): Promise<void>;
export interface AssignRoleInput {
    roleId: string;
    scopeType: ScopeType;
    scopeId: string | null;
}
export declare function assignRole(client: PoolClient, userId: string, input: AssignRoleInput, actor: Actor, 
/** T-0702: the members API manages with `users.edit`; the legacy rbac route keeps `roles.edit`. */
managingKey?: PermissionKey): Promise<AssignmentRow>;
export declare function revokeAssignment(client: PoolClient, userId: string, assignmentId: string, actor: Actor, 
/** T-0702: see assignRole. */
managingKey?: PermissionKey): Promise<void>;
export interface MemberAssignment {
    assignmentId: string;
    userId: string;
    roleId: string;
    slug: string;
    name: string;
    createdAt: Date;
    /** Permission keys of the role: lets the caller derive facts such as firm-wide reach without rbac knowing them. */
    permissionKeys: string[];
}
/** Every assignment at exactly `scope` (optionally one user's), with role names and keys. */
export declare function listAssignmentsAt(client: PoolClient, scope: ScopeRef, userId?: string): Promise<MemberAssignment[]>;
/**
 * One user's assignments at exactly `scope`, locked FOR UPDATE (id order). Every
 * members mutation starts here so two concurrent changes to one person serialise
 * before T-0701's checks read anything.
 */
export declare function lockMemberAssignments(client: PoolClient, userId: string, scope: ScopeRef): Promise<MemberAssignment[]>;
/** Roles by id (missing ids are absent from the result). Roles carry no tenant data. */
export declare function getRolesByIds(client: PoolClient, roleIds: string[]): Promise<RoleRow[]>;
export interface AssignableRoleRow {
    role: RoleRow;
    assignable: boolean;
}
/**
 * T-0702 D10: every role that exists for `scope`'s type (platform-owned, plus
 * custom roles owned by `partnerId`), each flagged with whether THIS actor could
 * grant it right now: their authority at exactly `scope` (T-0701 D1) must hold
 * `users.edit` and every key of the role. Same rule as `assertCanManageRoleAt`,
 * evaluated for display; the mutation paths still run the real check.
 */
export declare function listAssignableRolesAt(client: PoolClient, actorUserId: string, scope: ScopeRef, partnerId: string | null): Promise<AssignableRoleRow[]>;
/**
 * T-0601 D7: whether the caller holds `key` in at least one of their
 * assignment scopes. Used only by `scopeIndependent` routes (rbac.plugin.ts).
 */
export declare function holdsKeyInAnyScope(userId: string, key: PermissionKey): Promise<boolean>;
/** The distinct scopes the user holds a role in (exact, unexpanded). Used by tenancy discovery (T-0601). */
export declare function listMyScopes(userId: string): Promise<{
    scopeType: ScopeType;
    scopeId: string | null;
}[]>;
/**
 * Every scope the user holds a role in. Used by auth.service.ts at login to
 * resolve a default acting scope for a single-scope user, without auth
 * reaching into rbac's repository directly (HANDOFF §3.1) — sessions and
 * role assignments are different modules' tables.
 */
export declare function listMyAssignments(userId: string): Promise<AssignmentRow[]>;
/**
 * The permission set the plugin (and the effective-permissions endpoint)
 * actually check against — cache-aside over Postgres, per HANDOFF §5.4.
 * Exact-scope since T-0601 D4: no platform union (see rbac.repository.ts).
 */
export declare function getEffectivePermissions(userId: string, scopeType: ScopeType, scopeId: string | null): Promise<PermissionKey[]>;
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
export declare function getEffectivePermissionsForCaller(actorUserId: string, targetUserId: string, scopeType: ScopeType, scopeId: string | null): Promise<PermissionKey[]>;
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
export declare function callerReachesScope(userId: string, scopeType: ScopeType, scopeId: string | null): Promise<boolean>;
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
export declare function callerReachablePartnerIds(userId: string): Promise<{
    all: boolean;
    ids: string[];
}>;
