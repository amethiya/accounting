
import type { PoolClient } from 'pg';

import { requireAuditWriter } from './rbac.audit.js';
import {
  buildCacheKey,
  invalidateAllCacheForUser,
  invalidateCacheKey,
  readEffectivePermissionsCache,
  writeEffectivePermissionsCache,
} from './rbac.cache.js';
import * as rbacRepository from './rbac.repository.js';
import type { AssignmentRow, PermissionRow, RoleRow } from './rbac.repository.js';
import { afterCommit } from '../../common/after-commit.js';
import { AUDIT_ACTIONS, type AuditEvent } from '../../common/audit-contract.js';
import { permissionScopeOf } from '../../common/context.js';
import type { ScopeType, TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { allPermissionKeys, SUPPORT_VIEW_KEYS, type PermissionKey } from '../../db/seeds/permission-matrix.js';

/**
 * All rbac business logic (HANDOFF §3.1): fail-closed checking lives in
 * plugins/rbac.plugin.ts and calls `getEffectivePermissions` below; every
 * mutation here invalidates the cache immediately and writes an audit entry.
 */

export type { RoleRow } from './rbac.repository.js';

export type Actor = { userId?: string; ip?: string; requestId?: string };

const KNOWN_PERMISSION_KEYS = new Set<string>(allPermissionKeys());

/** Used by rbac.plugin.ts to deny an unrecognised permission key before ever checking who the caller is. */
export function isKnownPermissionKey(key: string): key is PermissionKey {
  return KNOWN_PERMISSION_KEYS.has(key);
}

export interface RoleWithPermissions extends RoleRow {
  permissions: PermissionKey[];
}

export async function listPermissions(): Promise<PermissionRow[]> {
  return rbacRepository.listPermissions();
}

/** M48: a role made by a company, a firm or a partner is known only there, and to the platform. */
export interface RoleViewer {
  scopeType: ScopeType;
  companyId: string | null;
  caFirmId: string | null;
  partnerId: string | null;
}

function isVisibleTo(role: RoleRow, viewer: RoleViewer): boolean {
  if (viewer.scopeType === 'platform') return true;
  if (role.ownerCompanyId) return role.ownerCompanyId === viewer.companyId;
  if (role.ownerCaFirmId) return role.ownerCaFirmId === viewer.caFirmId;
  return role.partnerId === null || role.partnerId === viewer.partnerId;
}

export async function listRoles(viewer: RoleViewer): Promise<RoleRow[]> {
  return (await rbacRepository.listRoles()).filter((role) => isVisibleTo(role, viewer));
}

export async function getRoleWithPermissions(roleId: string, viewer: RoleViewer): Promise<RoleWithPermissions> {
  const role = await rbacRepository.getRoleById(roleId);
  if (!role || !isVisibleTo(role, viewer)) {
    throw new AppError('RBAC_ROLE_NOT_FOUND');
  }
  const permissions = await rbacRepository.getRolePermissionKeys(roleId);
  return { ...role, permissions };
}

/**
 * The scope that OWNS a role, whose administrators may edit it (T-0708, M48): the
 * company, CA firm or partner that made it, otherwise the platform.
 */
function owningScopeOf(role: RoleRow): ScopeRef {
  if (role.ownerCompanyId) return { scopeType: 'company', scopeId: role.ownerCompanyId };
  if (role.ownerCaFirmId) return { scopeType: 'ca_firm', scopeId: role.ownerCaFirmId };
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
export async function updateRolePermissions(
  client: PoolClient,
  roleId: string,
  permissionKeys: PermissionKey[],
  actor: Actor,
): Promise<RoleWithPermissions> {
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
  // M48: a company's or firm's own role is changed through the custom-roles module, which also checks approval rules and the version.
  if (role.ownerCompanyId || role.ownerCaFirmId) {
    throw new AppError('RBAC_ROLE_NOT_FOUND');
  }

  const authority = await rbacRepository.authorityKeys(client, actor.userId, owningScopeOf(role).scopeType, owningScopeOf(role).scopeId);
  if (!authority.has('roles.edit')) {
    throw new AppError('RBAC_AUTHORITY_MISSING', { key: 'roles.edit' });
  }
  const desired = [...new Set(permissionKeys)];
  if (desired.some((key) => !authority.has(key))) {
    throw new AppError('RBAC_ROLE_EXCEEDS_GRANTOR', { role: role.slug });
  }

  await replaceKeys(client, role, desired);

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
 * Steps 4 and 5 above, for a role the caller has locked and may edit: keeps an administrator wherever the role is held,
 * writes the exact key set, and clears the cached rights of everyone holding it after COMMIT.
 */
async function replaceKeys(client: PoolClient, role: RoleRow, desired: PermissionKey[]): Promise<void> {
  const roleId = role.id;
  const assignments = await rbacRepository.lockAssignmentsOfRole(client, roleId);
  const currentKeys = await rbacRepository.getRolePermissionKeysTx(client, roleId);

  if (currentKeys.includes(ADMINISTRATOR_KEY) && !desired.includes(ADMINISTRATOR_KEY)) {
    // Every scope holding this role loses its administrators drawn from it.
    const seen = new Set<string>();
    for (const held of assignments) {
      const id = `${held.scopeType}:${held.scopeId ?? ''}`;
      if (seen.has(id)) continue;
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
}

/**
 * T-0708 — the audit row commits or rolls back with the change it describes
 * (same request transaction). A foreign `companyId` (a company other than the
 * request's active one) needs the cross-scope writer; the caller's authority
 * over that scope was already proven by `assertCanManageRoleAt`.
 */
async function auditInRequest(client: PoolClient, event: AuditEvent, actor: Actor): Promise<void> {
  const writer = requireAuditWriter();
  if (event.companyId) {
    await writer.recordOnAcrossScopes(client, event, actor);
  } else {
    await writer.recordOn(client, event, actor);
  }
}

export interface ScopeRef {
  scopeType: ScopeType;
  scopeId: string | null;
}

/** T-0701 D5: the key that marks a user administrator of a scope. */
const ADMINISTRATOR_KEY: PermissionKey = 'users.edit';

/**
 * T-0701 D3/D6 — the one check every "grant or remove a role" path calls.
 * The actor's authority at EXACTLY `scope` (D1) must contain `managingKey`
 * and every key of `role` (no escalation). Runs on the request client, inside
 * the request transaction. Fails closed: no authority means a 403.
 */
export async function assertCanManageRoleAt(
  client: PoolClient,
  actorUserId: string,
  scope: ScopeRef,
  role: RoleRow,
  managingKey: PermissionKey,
): Promise<void> {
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
export async function assertKeepsAdministrator(
  client: PoolClient,
  scope: ScopeRef,
  change: { removeAssignmentIds: string[] },
): Promise<void> {
  const remaining = await rbacRepository.countAdministrators(client, scope.scopeType, scope.scopeId, change.removeAssignmentIds);
  if (remaining < 1) {
    throw new AppError('RBAC_LAST_ADMINISTRATOR');
  }
}

// ------------------------------------------------------- M48 custom roles
//
// The rules about names, use in approval rules and what a partner offers live in the custom-roles module; what may be
// put into a role, and who may do it, is decided here with the same authority check as every other grant.

/** The keys `actorUserId` may put into a role at `scope`: what they hold there, and never more than the built-in roles of that kind have. */
export async function grantableKeysAt(client: PoolClient, actorUserId: string, scope: ScopeRef): Promise<{ authority: Set<string>; grantable: Set<string> }> {
  const authority = await rbacRepository.authorityKeys(client, actorUserId, scope.scopeType, scope.scopeId);
  const ceiling = new Set<string>();
  for (const { role, permissionKeys } of await rbacRepository.listRolesForScopeType(client, scope.scopeType, null, null)) {
    if (role.isSystem) permissionKeys.forEach((key) => ceiling.add(key));
  }
  return { authority, grantable: new Set([...authority].filter((key) => ceiling.has(key))) };
}

async function assertMayWriteRole(
  client: PoolClient,
  actorUserId: string,
  scope: ScopeRef,
  managingKey: PermissionKey,
  roleName: string,
  keys: readonly string[],
): Promise<void> {
  const { authority, grantable } = await grantableKeysAt(client, actorUserId, scope);
  if (!authority.has(managingKey)) throw new AppError('RBAC_AUTHORITY_MISSING', { key: managingKey });
  if (keys.some((key) => !grantable.has(key))) throw new AppError('RBAC_ROLE_EXCEEDS_GRANTOR', { role: roleName });
}

export interface OwnedRoleInput {
  name: string;
  description: string | null;
  permissionKeys: PermissionKey[];
}

/** Null when the name is taken. */
export async function createOwnedRole(
  client: PoolClient,
  actorUserId: string,
  scope: ScopeRef & { scopeId: string },
  input: OwnedRoleInput & { slug: string; basedOnRoleId: string | null },
): Promise<RoleRow | null> {
  await assertMayWriteRole(client, actorUserId, scope, 'roles.create', input.name, input.permissionKeys);
  const role = await rbacRepository.insertOwnedRole(client, { ...scope, ...input });
  if (!role) return null;
  await rbacRepository.replaceRolePermissionsTx(client, role.id, await rbacRepository.getPermissionIdsByKeysTx(client, input.permissionKeys));
  return role;
}

/** Locks a role that `scope` itself made. Any other role reads as not found, a built-in one as not editable. */
export async function lockOwnedRole(client: PoolClient, scope: ScopeRef, roleId: string): Promise<RoleWithPermissions> {
  const role = await rbacRepository.lockRoleById(client, roleId);
  if (!role) throw new AppError('RBAC_ROLE_NOT_FOUND');
  if (role.isSystem) throw new AppError('RBAC_SYSTEM_ROLE_NOT_EDITABLE', { role: role.name });
  const owner = owningScopeOf(role);
  if (owner.scopeType !== scope.scopeType || owner.scopeId !== scope.scopeId) throw new AppError('RBAC_ROLE_NOT_FOUND');
  return { ...role, permissions: await rbacRepository.getRolePermissionKeysTx(client, roleId) };
}

/** `role` comes from `lockOwnedRole`. The caller must hold everything the role has now and will have. False when the name is taken. */
export async function updateOwnedRole(client: PoolClient, actorUserId: string, role: RoleWithPermissions, input: OwnedRoleInput): Promise<boolean> {
  await assertMayWriteRole(client, actorUserId, owningScopeOf(role), 'roles.edit', role.name, [...role.permissions, ...input.permissionKeys]);
  if (!(await rbacRepository.updateOwnedRole(client, role.id, input.name, input.description))) return false;
  await replaceKeys(client, role, input.permissionKeys);
  return true;
}

/** `role` comes from `lockOwnedRole`, and the caller has checked that nobody holds it. */
export async function deleteOwnedRole(client: PoolClient, actorUserId: string, role: RoleWithPermissions): Promise<void> {
  await assertMayWriteRole(client, actorUserId, owningScopeOf(role), 'roles.delete', role.name, role.permissions);
  await rbacRepository.deleteRole(client, role.id);
}

/** Built-in roles the partner does not offer its client companies. */
export async function blockedRoleIds(client: PoolClient, partnerId: string | null): Promise<ReadonlySet<string>> {
  return new Set(partnerId ? await rbacRepository.listBlockedRoleIds(client, partnerId) : []);
}

export async function setBlockedRoles(client: PoolClient, actorUserId: string, partnerId: string, roleIds: string[]): Promise<void> {
  const authority = await rbacRepository.authorityKeys(client, actorUserId, 'partner', partnerId);
  if (!authority.has('roles.edit')) throw new AppError('RBAC_AUTHORITY_MISSING', { key: 'roles.edit' });
  await rbacRepository.replaceBlockedRoles(client, partnerId, roleIds, actorUserId);
}

export interface AssignRoleInput {
  roleId: string;
  scopeType: ScopeType;
  scopeId: string | null;
}

export async function assignRole(
  client: PoolClient,
  userId: string,
  input: AssignRoleInput,
  actor: Actor,
  /** T-0702: the members API manages with `users.edit`; the legacy rbac route keeps `roles.edit`. */
  managingKey: PermissionKey = 'roles.edit',
  /** Runs once the actor's authority is proven and before anything is written, so its refusal tells an outsider nothing. */
  beforeGrant?: () => Promise<void>,
): Promise<AssignmentRow> {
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
  if (role.scopeType !== input.scopeType || (owningScopeOf(role).scopeType === input.scopeType && owningScopeOf(role).scopeId !== input.scopeId)) {
    throw new AppError('RBAC_ROLE_SCOPE_MISMATCH', { role: role.slug, roleScope: role.scopeType, requestedScope: input.scopeType });
  }

  if (!actor.userId) {
    throw new AppError('RBAC_ACTOR_REQUIRED');
  }

  await rbacRepository.shareLockRole(client, role.id);
  await assertCanManageRoleAt(client, actor.userId, { scopeType: input.scopeType, scopeId: input.scopeId }, role, managingKey);

  await beforeGrant?.();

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

  await auditInRequest(
    client,
    {
      action: AUDIT_ACTIONS.ROLE_ASSIGNED,
      scopeType: input.scopeType,
      scopeId: input.scopeId,
      companyId: input.scopeType === 'company' ? input.scopeId : null,
      entityType: 'user_role_assignment',
      entityId: assignment.id,
      summary: { userId, roleId: input.roleId, roleSlug: role.slug },
    },
    actor,
  );

  return assignment;
}

/** Every role a person holds, anywhere, on the caller's transaction. */
export async function listAssignmentsOf(client: PoolClient, userId: string): Promise<{ scopeType: ScopeType; scopeId: string | null; slug: string }[]> {
  return rbacRepository.listAssignmentsOf(client, userId);
}

/** The only roles an accounting firm may hand out at a customer, and what the firm's person must hold to do so. */
const FIRM_GIVEN_ROLES: Record<string, readonly PermissionKey[]> = {
  'portal-customer': ['portal.share'],
  'business-owner': ['portal.share', 'users.create'],
};

/**
 * Gives a customer's person access, or takes it back, on behalf of the accounting firm that looks after the company.
 * This is the one path where authority comes from another scope (the firm) than the assignment's own, so it is limited to
 * two system roles, and an owner can only be named where the company has nobody who manages its users. The caller has
 * already checked that the firm actively serves the company and that this person may work on it.
 */
export async function changeFirmGivenRole(
  client: PoolClient,
  input: { firmId: string; companyId: string; userId: string; roleSlug: string; give: boolean },
  actor: Actor,
): Promise<{ roleId: string }> {
  const needed = FIRM_GIVEN_ROLES[input.roleSlug];
  if (!needed || !actor.userId) throw new AppError('RBAC_ACTOR_REQUIRED');
  const authority = await rbacRepository.authorityKeys(client, actor.userId, 'ca_firm', input.firmId);
  for (const key of needed) if (!authority.has(key)) throw new AppError('RBAC_AUTHORITY_MISSING', { key });

  const role = (await rbacRepository.listRoles()).find((r) => r.isSystem && r.slug === input.roleSlug);
  if (!role) throw new AppError('RBAC_ROLE_NOT_FOUND');
  const company = { scopeType: 'company' as const, scopeId: input.companyId };
  await rbacRepository.shareLockRole(client, role.id);
  const existing = await rbacRepository.findAssignment(client, input.userId, role.id, 'company', input.companyId);
  let assignmentId: string;
  if (input.give) {
    if (existing) throw new AppError('PORTAL_LOGIN_EXISTS');
    if (input.roleSlug === 'business-owner') {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`firm-given-owner:${input.companyId}`]);
      if (await hasAdministratorAt(client, company)) throw new AppError('PORTAL_LOGIN_HAS_OWNER');
    }
    assignmentId = (await rbacRepository.insertAssignment(client, { userId: input.userId, roleId: role.id, ...company, createdBy: actor.userId })).id;
  } else {
    if (!existing) return { roleId: role.id };
    assignmentId = existing.id;
    await rbacRepository.deleteAssignment(client, assignmentId);
  }
  invalidateCacheForScopesAfterCommit(client, [{ userId: input.userId, ...company }]);
  await auditInRequest(
    client,
    {
      action: input.give ? AUDIT_ACTIONS.ROLE_ASSIGNED : AUDIT_ACTIONS.ROLE_REVOKED,
      ...company,
      companyId: input.companyId,
      entityType: 'user_role_assignment',
      entityId: assignmentId,
      summary: { userId: input.userId, roleId: role.id, roleSlug: role.slug, byFirmId: input.firmId },
    },
    actor,
  );
  return { roleId: role.id };
}

export async function revokeAssignment(
  client: PoolClient,
  userId: string,
  assignmentId: string,
  actor: Actor,
  /** T-0702: see assignRole. */
  managingKey: PermissionKey = 'roles.edit',
): Promise<void> {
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

  await auditInRequest(
    client,
    {
      action: AUDIT_ACTIONS.ROLE_REVOKED,
      scopeType: assignment.scopeType,
      scopeId: assignment.scopeId,
      companyId: assignment.scopeType === 'company' ? assignment.scopeId : null,
      entityType: 'user_role_assignment',
      entityId: assignmentId,
      summary: { userId, roleId: assignment.roleId },
    },
    actor,
  );
}

// ------------------------------------------------------------ T-0702 members
//
// Reads the users module needs about assignments and roles at one scope. They
// live here because `user_role_assignments` and `roles` are rbac's tables
// (HANDOFF §3.1, rule 12): the users module never queries them itself.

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
export async function listAssignmentsAt(client: PoolClient, scope: ScopeRef, userId?: string): Promise<MemberAssignment[]> {
  return rbacRepository.listAssignmentsAt(client, scope.scopeType, scope.scopeId, userId);
}

/**
 * One user's assignments at exactly `scope`, locked FOR UPDATE (id order). Every
 * members mutation starts here so two concurrent changes to one person serialise
 * before T-0701's checks read anything.
 */
export async function lockMemberAssignments(client: PoolClient, userId: string, scope: ScopeRef): Promise<MemberAssignment[]> {
  return rbacRepository.lockAssignmentsAt(client, userId, scope.scopeType, scope.scopeId);
}

/** Roles by id (missing ids are absent from the result). Roles carry no tenant data. */
export async function getRolesByIds(client: PoolClient, roleIds: string[]): Promise<RoleRow[]> {
  return rbacRepository.getRolesByIdsTx(client, roleIds);
}

/** M20: every role usable at a scope, with its permission keys: built-in, `partnerId`'s, and the scope's own (none when `scopeId` is null). */
export async function listRolesWithKeys(
  client: PoolClient,
  scope: ScopeRef,
  partnerId: string | null,
): Promise<{ role: RoleRow; permissionKeys: string[] }[]> {
  return rbacRepository.listRolesForScopeType(client, scope.scopeType, scope.scopeId, partnerId);
}

export interface AssignableRoleRow {
  role: RoleRow;
  assignable: boolean;
  /** False when the company's partner does not offer this role (M48). */
  offered: boolean;
}

/**
 * T-0702 D10: every role that exists for `scope`'s type (platform-owned, plus
 * custom roles owned by `partnerId`), each flagged with whether THIS actor could
 * grant it right now: their authority at exactly `scope` (T-0701 D1) must hold
 * `users.edit` and every key of the role. Same rule as `assertCanManageRoleAt`,
 * evaluated for display; the mutation paths still run the real check.
 */
export async function listAssignableRolesAt(
  client: PoolClient,
  actorUserId: string,
  scope: ScopeRef,
  partnerId: string | null,
): Promise<AssignableRoleRow[]> {
  const authority = await rbacRepository.authorityKeys(client, actorUserId, scope.scopeType, scope.scopeId);
  const found = await rbacRepository.listRolesForScopeType(client, scope.scopeType, scope.scopeId, partnerId);
  const blocked = scope.scopeType === 'company' ? await blockedRoleIds(client, partnerId) : new Set<string>();
  const canManage = authority.has(ADMINISTRATOR_KEY);
  return found.map(({ role, permissionKeys }) => ({
    role,
    offered: !blocked.has(role.id),
    assignable: !blocked.has(role.id) && canManage && permissionKeys.every((key) => authority.has(key)),
  }));
}

/**
 * T-0601 D7: whether the caller holds `key` in at least one of their
 * assignment scopes. Used only by `scopeIndependent` routes (rbac.plugin.ts).
 */
export async function holdsKeyInAnyScope(userId: string, key: PermissionKey): Promise<boolean> {
  return rbacRepository.holdsKeyInAnyScope(userId, key);
}

/** The distinct scopes the user holds a role in (exact, unexpanded). Used by tenancy discovery (T-0601). */
export async function listMyScopes(userId: string): Promise<{ scopeType: ScopeType; scopeId: string | null }[]> {
  return rbacRepository.listDistinctAssignmentScopes(userId);
}

/**
 * Every scope the user holds a role in. Used by auth.service.ts at login to
 * resolve a default acting scope for a single-scope user, without auth
 * reaching into rbac's repository directly (HANDOFF §3.1) — sessions and
 * role assignments are different modules' tables.
 */
export async function listMyAssignments(userId: string): Promise<AssignmentRow[]> {
  return rbacRepository.listAssignmentsForUser(userId);
}

/**
 * The permission set the plugin (and the effective-permissions endpoint)
 * actually check against — cache-aside over Postgres, per HANDOFF §5.4.
 * Exact-scope since T-0601 D4: no platform union (see rbac.repository.ts).
 */
export async function getEffectivePermissions(
  userId: string,
  scopeType: ScopeType,
  scopeId: string | null,
): Promise<PermissionKey[]> {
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
 * What this REQUEST may do: the admitting assignment's set (T-0601 D4), plus the read keys of an open support window
 * (M46). The window only ever adds `*.view` keys, and the rbac plugin honours them for reads alone. Everything that asks
 * about the caller of the current request uses this; `getEffectivePermissions` answers for one assignment scope.
 */
export async function getRequestPermissions(userId: string, tenancy: TenancyContext): Promise<PermissionKey[]> {
  const scope = permissionScopeOf(tenancy);
  const keys = await getEffectivePermissions(userId, scope.scopeType, scope.scopeId);
  return tenancy.supportAccess ? [...new Set([...keys, ...SUPPORT_VIEW_KEYS])] : keys;
}

/** Does anyone hold `users.edit` at exactly this scope? (M46: whether a company can answer for itself.) */
export async function hasAdministratorAt(client: PoolClient, scope: ScopeRef): Promise<boolean> {
  return (await rbacRepository.countAdministrators(client, scope.scopeType, scope.scopeId, [])) > 0;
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
export async function getEffectivePermissionsForCaller(
  actorUserId: string,
  targetUserId: string,
  scopeType: ScopeType,
  scopeId: string | null,
): Promise<PermissionKey[]> {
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
export async function callerReachesScope(userId: string, scopeType: ScopeType, scopeId: string | null): Promise<boolean> {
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
export async function callerReachablePartnerIds(userId: string): Promise<{ all: boolean; ids: string[] }> {
  return rbacRepository.reachablePartnerIds(userId);
}

/**
 * Registers the cache clearing for every (user, scope) whose permission set a
 * change affects, to run AFTER the request transaction commits (T-0708). A
 * platform-scoped grant contributes to every cached scope of that user
 * (HANDOFF §5.4, same reasoning as before T-0708), so it clears all of the
 * user's keys; any other scope clears its own exact key.
 */
function invalidateCacheForScopesAfterCommit(
  client: PoolClient,
  scopes: ReadonlyArray<{ userId: string; scopeType: ScopeType; scopeId: string | null }>,
): void {
  const unique = [...new Map(scopes.map((scope) => [`${scope.userId}:${scope.scopeType}:${scope.scopeId ?? ''}`, scope])).values()];
  afterCommit(client, async () => {
    await Promise.all(
      unique.map((scope) =>
        scope.scopeType === 'platform'
          ? invalidateAllCacheForUser(scope.userId)
          : invalidateCacheKey(buildCacheKey(scope.userId, scope.scopeType, scope.scopeId)),
      ),
    );
  });
}
