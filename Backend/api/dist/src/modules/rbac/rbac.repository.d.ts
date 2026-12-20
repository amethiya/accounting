import type { PoolClient } from 'pg';
import type { ScopeType } from '../../common/context.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
/**
 * Data access only — every business rule (system-role protection, cache
 * invalidation, audit writes) lives in rbac.service.ts (HANDOFF §3.1).
 *
 * None of these tables carry row-level security (see migration 0001 — only
 * the tenant tables do), so the ordinary runtime `db` connection is fine
 * here. The seed scripts are the one place that need the owner connection,
 * because they also write to the RLS-protected tenant tables.
 */
export interface PermissionRow {
    id: string;
    key: string;
    module: string;
    action: string;
    description: string | null;
}
export interface RoleRow {
    id: string;
    name: string;
    slug: string;
    scopeType: ScopeType;
    isSystem: boolean;
    partnerId: string | null;
    description: string | null;
}
export interface AssignmentRow {
    id: string;
    userId: string;
    roleId: string;
    scopeType: ScopeType;
    scopeId: string | null;
    createdAt: Date;
}
export interface AssignmentScope {
    userId: string;
    scopeType: ScopeType;
    scopeId: string | null;
}
export declare function listPermissions(): Promise<PermissionRow[]>;
export declare function listRoles(): Promise<RoleRow[]>;
export declare function getRoleById(roleId: string): Promise<RoleRow | null>;
export declare function getRolePermissionKeys(roleId: string): Promise<PermissionKey[]>;
export declare function getPermissionIdsByKeys(keys: PermissionKey[]): Promise<string[]>;
/** Full reconciliation, inside a transaction: whatever is passed becomes the role's exact grant set. */
export declare function replaceRolePermissions(roleId: string, permissionIds: string[]): Promise<void>;
/**
 * Whether `userId` holds a platform-scoped assignment (reaches every scope)
 * or an assignment matching `scopeType`/`scopeId` exactly. Used to authorize
 * cross-user rbac operations against the *caller's own* real assignments,
 * never against a scope taken from request input — see rbac.service.ts's
 * `assignRole` (B1) and `getEffectivePermissionsForCaller` (B3).
 */
export declare function hasReachableScope(userId: string, scopeType: ScopeType, scopeId: string | null): Promise<boolean>;
/**
 * Every `partner` id `userId` actually reaches — a platform-scoped assignment
 * reaches every partner (`{ all: true }`), otherwise the distinct set of
 * `partner`-scope assignment ids they hold directly. Mirrors
 * `hasReachableScope`'s "platform reaches everywhere, otherwise exact scope"
 * rule, but enumerates rather than tests a single scope, for callers that
 * need to filter a *list* by actual reachability (tenancy.service.ts's
 * `listPartners`, T-0209 finding 2) rather than by the caller's currently
 * *acting* scope, which under-returns whenever the acting scope differs from
 * (or is narrower than) everything the caller's real assignments reach.
 */
export declare function reachablePartnerIds(userId: string): Promise<{
    all: boolean;
    ids: string[];
}>;
/** Every scope a user holds a role in — used at login to resolve a default acting scope (T-0204). */
export declare function listAssignmentsForUser(userId: string): Promise<AssignmentRow[]>;
export declare function findAssignment(client: PoolClient, userId: string, roleId: string, scopeType: ScopeType, scopeId: string | null): Promise<AssignmentRow | null>;
export declare function insertAssignment(client: PoolClient, input: {
    userId: string;
    roleId: string;
    scopeType: ScopeType;
    scopeId: string | null;
    createdBy: string | null;
}): Promise<AssignmentRow>;
export declare function getAssignmentById(client: PoolClient, assignmentId: string): Promise<AssignmentRow | null>;
export declare function deleteAssignment(client: PoolClient, assignmentId: string): Promise<void>;
/** Permission keys of one role, read on the request client. */
export declare function getRolePermissionKeysTx(client: PoolClient, roleId: string): Promise<PermissionKey[]>;
/**
 * T-0701 D1: the user's authority at EXACTLY `scope`: the union of keys of
 * their assignments at that scope if they hold any there; otherwise the keys of
 * their platform assignments if any; otherwise empty. Never the union of the
 * two, and never consults engagements (D2).
 */
export declare function authorityKeys(client: PoolClient, userId: string, scopeType: ScopeType, scopeId: string | null): Promise<Set<string>>;
/**
 * T-0701 D5/D6: distinct users whose assignments at exactly this scope carry
 * `users.edit`, ignoring `excludeAssignmentIds`. Locks EVERY administrator
 * assignment row at the scope (ordered by id, so concurrent callers lock in the
 * same order) with FOR UPDATE: two concurrent demotions serialise here, and the
 * second sees the first's delete once it proceeds.
 */
export declare function countAdministrators(client: PoolClient, scopeType: ScopeType, scopeId: string | null, excludeAssignmentIds: string[]): Promise<number>;
/** The role row, locked FOR UPDATE: two concurrent edits of one role serialise here. */
export declare function lockRoleById(client: PoolClient, roleId: string): Promise<RoleRow | null>;
/**
 * Shared lock on the role row: a grant or revoke of this role waits for an
 * in-flight edit of its permissions (which holds FOR UPDATE) and then reads the
 * edited set, instead of authorising against keys that are about to change.
 */
export declare function shareLockRole(client: PoolClient, roleId: string): Promise<void>;
/** Every assignment of the role, locked FOR UPDATE in id order, so a concurrent grant/revoke waits for this edit. */
export declare function lockAssignmentsOfRole(client: PoolClient, roleId: string): Promise<AssignmentScope[] & {
    ids: string[];
}>;
/** Ids of the role's own assignments at exactly one scope (already locked by the caller). */
export declare function assignmentIdsOfRoleAt(client: PoolClient, roleId: string, scopeType: ScopeType, scopeId: string | null): Promise<string[]>;
export declare function getPermissionIdsByKeysTx(client: PoolClient, keys: PermissionKey[]): Promise<string[]>;
/** Replace the role's exact grant set on the request client. */
export declare function replaceRolePermissionsTx(client: PoolClient, roleId: string, permissionIds: string[]): Promise<void>;
/** Every distinct (user, scope) combination currently holding this role — used to invalidate every cache entry a permission change affects. */
export declare function getAssignmentScopesForRole(roleId: string): Promise<AssignmentScope[]>;
/**
 * The effective permission set for a user in one scope (T-0601 D4): the
 * permissions of the roles they hold at EXACTLY this scope. There is no
 * platform union: a platform role does not leak its keys into a company where
 * the caller was admitted through a different assignment. Containment checks
 * ("platform reaches everywhere") stay in `hasReachableScope`.
 */
export declare function getEffectivePermissionKeys(userId: string, scopeType: ScopeType, scopeId: string | null): Promise<PermissionKey[]>;
/** The distinct scopes the user holds at least one role in (exact, no expansion). */
export declare function listDistinctAssignmentScopes(userId: string): Promise<{
    scopeType: ScopeType;
    scopeId: string | null;
}[]>;
/**
 * Whether the key is held in AT LEAST ONE of the caller's assignment scopes
 * (T-0601 D7, `scopeIndependent` routes). Necessary, never sufficient: the
 * service still checks the key against each target's own `via` set.
 */
export declare function holdsKeyInAnyScope(userId: string, key: PermissionKey): Promise<boolean>;
export declare function listAssignmentsAt(client: PoolClient, scopeType: ScopeType, scopeId: string | null, userId?: string): Promise<{
    assignmentId: string;
    userId: string;
    roleId: string;
    slug: string;
    name: string;
    createdAt: Date;
    permissionKeys: string[];
}[]>;
export declare function lockAssignmentsAt(client: PoolClient, userId: string, scopeType: ScopeType, scopeId: string | null): Promise<{
    assignmentId: string;
    userId: string;
    roleId: string;
    slug: string;
    name: string;
    createdAt: Date;
    permissionKeys: string[];
}[]>;
export declare function getRolesByIdsTx(client: PoolClient, roleIds: string[]): Promise<RoleRow[]>;
/** Roles of one scope type that `partnerId` may use: platform-owned ones, plus its own custom roles. */
export declare function listRolesForScopeType(client: PoolClient, scopeType: ScopeType, partnerId: string | null): Promise<{
    role: RoleRow;
    permissionKeys: string[];
}[]>;
