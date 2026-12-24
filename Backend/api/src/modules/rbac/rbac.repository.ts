import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import type { PoolClient } from 'pg';

import type { ScopeType } from '../../common/context.js';
import { db } from '../../db/client.js';
import { permissions, rolePermissions, roles, userRoleAssignments } from '../../db/schema/index.js';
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
  /** M48: the company or CA firm that made this role; both null for built-in and partner roles. */
  ownerCompanyId: string | null;
  ownerCaFirmId: string | null;
  basedOnRoleId: string | null;
  version: number;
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

const permissionColumns = {
  id: permissions.id,
  key: permissions.key,
  module: permissions.module,
  action: permissions.action,
  description: permissions.description,
};

const roleColumns = {
  id: roles.id,
  name: roles.name,
  slug: roles.slug,
  scopeType: roles.scopeType,
  isSystem: roles.isSystem,
  partnerId: roles.partnerId,
  description: roles.description,
  ownerCompanyId: roles.ownerCompanyId,
  ownerCaFirmId: roles.ownerCaFirmId,
  basedOnRoleId: roles.basedOnRoleId,
  version: roles.version,
};

const assignmentColumns = {
  id: userRoleAssignments.id,
  userId: userRoleAssignments.userId,
  roleId: userRoleAssignments.roleId,
  scopeType: userRoleAssignments.scopeType,
  scopeId: userRoleAssignments.scopeId,
  createdAt: userRoleAssignments.createdAt,
};

export async function listPermissions(): Promise<PermissionRow[]> {
  return db.select(permissionColumns).from(permissions).orderBy(permissions.module, permissions.action);
}

export async function listRoles(): Promise<RoleRow[]> {
  return db.select(roleColumns).from(roles).orderBy(roles.scopeType, roles.name);
}

export async function getRoleById(roleId: string): Promise<RoleRow | null> {
  const rows = await db.select(roleColumns).from(roles).where(eq(roles.id, roleId)).limit(1);
  return rows[0] ?? null;
}

export async function getRolePermissionKeys(roleId: string): Promise<PermissionKey[]> {
  const rows = await db
    .select({ key: permissions.key })
    .from(rolePermissions)
    .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
    .where(eq(rolePermissions.roleId, roleId));
  return rows.map((row) => row.key as PermissionKey).sort();
}

export async function getPermissionIdsByKeys(keys: PermissionKey[]): Promise<string[]> {
  if (keys.length === 0) return [];
  const rows = await db.select({ id: permissions.id }).from(permissions).where(inArray(permissions.key, keys));
  return rows.map((row) => row.id);
}

/** Full reconciliation, inside a transaction: whatever is passed becomes the role's exact grant set. */
export async function replaceRolePermissions(roleId: string, permissionIds: string[]): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId));
    if (permissionIds.length > 0) {
      await tx.insert(rolePermissions).values(permissionIds.map((permissionId) => ({ roleId, permissionId })));
    }
  });
}

function scopeIdCondition(scopeId: string | null) {
  return scopeId === null ? isNull(userRoleAssignments.scopeId) : eq(userRoleAssignments.scopeId, scopeId);
}

/**
 * Containment: "platform reaches everywhere; otherwise only the exact same
 * scope". Decides whether a caller may assign a role into, or inspect
 * permissions for, a scope (`hasReachableScope` below, B1/B3). It must NOT be
 * used to compute a permission set: that is `exactScopeCondition` (T-0601 D4).
 */
function reachableScopeCondition(scopeType: ScopeType, scopeId: string | null) {
  return scopeType === 'platform'
    ? eq(userRoleAssignments.scopeType, 'platform')
    : or(
        eq(userRoleAssignments.scopeType, 'platform'),
        and(eq(userRoleAssignments.scopeType, scopeType), scopeIdCondition(scopeId)),
      );
}

/** Exactly this scope, nothing else. The permission-set rule (T-0601 D4): no platform union. */
function exactScopeCondition(scopeType: ScopeType, scopeId: string | null) {
  return and(eq(userRoleAssignments.scopeType, scopeType), scopeIdCondition(scopeId));
}
/**
 * Whether `userId` holds a platform-scoped assignment (reaches every scope)
 * or an assignment matching `scopeType`/`scopeId` exactly. Used to authorize
 * cross-user rbac operations against the *caller's own* real assignments,
 * never against a scope taken from request input — see rbac.service.ts's
 * `assignRole` (B1) and `getEffectivePermissionsForCaller` (B3).
 */
export async function hasReachableScope(userId: string, scopeType: ScopeType, scopeId: string | null): Promise<boolean> {
  const rows = await db
    .select({ id: userRoleAssignments.id })
    .from(userRoleAssignments)
    .where(and(eq(userRoleAssignments.userId, userId), reachableScopeCondition(scopeType, scopeId)))
    .limit(1);
  return rows.length > 0;
}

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
export async function reachablePartnerIds(userId: string): Promise<{ all: boolean; ids: string[] }> {
  const rows = await db
    .selectDistinct({ scopeType: userRoleAssignments.scopeType, scopeId: userRoleAssignments.scopeId })
    .from(userRoleAssignments)
    .where(
      and(
        eq(userRoleAssignments.userId, userId),
        or(eq(userRoleAssignments.scopeType, 'platform'), eq(userRoleAssignments.scopeType, 'partner')),
      ),
    );
  if (rows.some((row) => row.scopeType === 'platform')) {
    return { all: true, ids: [] };
  }
  const ids = rows.map((row) => row.scopeId).filter((id): id is string => id !== null);
  return { all: false, ids };
}

/** Every scope a user holds a role in — used at login to resolve a default acting scope (T-0204). */
export async function listAssignmentsForUser(userId: string): Promise<AssignmentRow[]> {
  return db.select(assignmentColumns).from(userRoleAssignments).where(eq(userRoleAssignments.userId, userId));
}

type AssignmentSqlRow = {
  id: string;
  user_id: string;
  role_id: string;
  scope_type: ScopeType;
  scope_id: string | null;
  created_at: Date;
};

const ASSIGNMENT_SQL_COLUMNS = 'ura.id, ura.user_id, ura.role_id, ura.scope_type, ura.scope_id, ura.created_at';

function toAssignmentRow(row: AssignmentSqlRow): AssignmentRow {
  return {
    id: row.id,
    userId: row.user_id,
    roleId: row.role_id,
    scopeType: row.scope_type,
    scopeId: row.scope_id,
    createdAt: row.created_at,
  };
}

// T-0701: the assignment read/write functions below take the request client so
// they join the request transaction. This is required, not cosmetic: the
// last-administrator guard holds row locks on this client, and a write through
// the pool-wide `db` would wait on those locks forever.

export async function findAssignment(
  client: PoolClient,
  userId: string,
  roleId: string,
  scopeType: ScopeType,
  scopeId: string | null,
): Promise<AssignmentRow | null> {
  const { rows } = await client.query<AssignmentSqlRow>(
    `SELECT ${ASSIGNMENT_SQL_COLUMNS} FROM user_role_assignments ura
      WHERE ura.user_id = $1 AND ura.role_id = $2 AND ura.scope_type = $3
        AND ura.scope_id IS NOT DISTINCT FROM $4
      LIMIT 1`,
    [userId, roleId, scopeType, scopeId],
  );
  return rows[0] ? toAssignmentRow(rows[0]) : null;
}

export async function insertAssignment(
  client: PoolClient,
  input: { userId: string; roleId: string; scopeType: ScopeType; scopeId: string | null; createdBy: string | null },
): Promise<AssignmentRow> {
  const { rows } = await client.query<AssignmentSqlRow>(
    `INSERT INTO user_role_assignments AS ura (user_id, role_id, scope_type, scope_id, created_by)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${ASSIGNMENT_SQL_COLUMNS}`,
    [input.userId, input.roleId, input.scopeType, input.scopeId, input.createdBy],
  );
  if (!rows[0]) throw new Error('Insert into user_role_assignments returned no row.');
  return toAssignmentRow(rows[0]);
}

export async function getAssignmentById(client: PoolClient, assignmentId: string): Promise<AssignmentRow | null> {
  const { rows } = await client.query<AssignmentSqlRow>(
    `SELECT ${ASSIGNMENT_SQL_COLUMNS} FROM user_role_assignments ura WHERE ura.id = $1 LIMIT 1`,
    [assignmentId],
  );
  return rows[0] ? toAssignmentRow(rows[0]) : null;
}

export async function deleteAssignment(client: PoolClient, assignmentId: string): Promise<void> {
  await client.query('DELETE FROM user_role_assignments WHERE id = $1', [assignmentId]);
}

/** Permission keys of one role, read on the request client. */
export async function getRolePermissionKeysTx(client: PoolClient, roleId: string): Promise<PermissionKey[]> {
  const { rows } = await client.query<{ key: string }>(
    `SELECT p.key FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id WHERE rp.role_id = $1`,
    [roleId],
  );
  return rows.map((row) => row.key as PermissionKey);
}

/**
 * T-0701 D1: the user's authority at EXACTLY `scope`: the union of keys of
 * their assignments at that scope if they hold any there; otherwise the keys of
 * their platform assignments if any; otherwise empty. Never the union of the
 * two, and never consults engagements (D2).
 */
export async function authorityKeys(
  client: PoolClient,
  userId: string,
  scopeType: ScopeType,
  scopeId: string | null,
): Promise<Set<string>> {
  const sql = (scopeClause: string) => `
    SELECT DISTINCT p.key
      FROM user_role_assignments ura
      JOIN role_permissions rp ON rp.role_id = ura.role_id
      JOIN permissions p ON p.id = rp.permission_id
     WHERE ura.user_id = $1 AND ${scopeClause}`;
  const held = await client.query<{ id: string }>(
    `SELECT ura.id FROM user_role_assignments ura
      WHERE ura.user_id = $1 AND ura.scope_type = $2 AND ura.scope_id IS NOT DISTINCT FROM $3 LIMIT 1`,
    [userId, scopeType, scopeId],
  );
  if (held.rows.length > 0) {
    const { rows } = await client.query<{ key: string }>(
      sql('ura.scope_type = $2 AND ura.scope_id IS NOT DISTINCT FROM $3'),
      [userId, scopeType, scopeId],
    );
    return new Set(rows.map((row) => row.key));
  }
  const { rows } = await client.query<{ key: string }>(sql("ura.scope_type = 'platform'"), [userId]);
  return new Set(rows.map((row) => row.key));
}

/**
 * T-0701 D5/D6: distinct users whose assignments at exactly this scope carry
 * `users.edit`, ignoring `excludeAssignmentIds`. Locks EVERY administrator
 * assignment row at the scope (ordered by id, so concurrent callers lock in the
 * same order) with FOR UPDATE: two concurrent demotions serialise here, and the
 * second sees the first's delete once it proceeds.
 */
export async function countAdministrators(
  client: PoolClient,
  scopeType: ScopeType,
  scopeId: string | null,
  excludeAssignmentIds: string[],
): Promise<number> {
  const { rows } = await client.query<{ id: string; user_id: string }>(
    `SELECT ura.id, ura.user_id
       FROM user_role_assignments ura
      WHERE ura.scope_type = $1 AND ura.scope_id IS NOT DISTINCT FROM $2
        AND EXISTS (SELECT 1 FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id
                     WHERE rp.role_id = ura.role_id AND p.key = 'users.edit')
      ORDER BY ura.id
        FOR UPDATE OF ura`,
    [scopeType, scopeId],
  );
  const excluded = new Set(excludeAssignmentIds);
  return new Set(rows.filter((row) => !excluded.has(row.id)).map((row) => row.user_id)).size;
}

// T-0708: the role-edit path runs entirely on the request client, inside the
// request transaction, so the row locks below are held until COMMIT.

type RoleSqlRow = {
  id: string;
  name: string;
  slug: string;
  scope_type: ScopeType;
  is_system: boolean;
  partner_id: string | null;
  description: string | null;
  owner_company_id: string | null;
  owner_ca_firm_id: string | null;
  based_on_role_id: string | null;
  version: number;
};

const ROLE_COLUMNS = `r.id, r.name, r.slug, r.scope_type, r.is_system, r.partner_id, r.description,
            r.owner_company_id, r.owner_ca_firm_id, r.based_on_role_id, r.version`;

function toRole(row: RoleSqlRow): RoleRow {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    scopeType: row.scope_type,
    isSystem: row.is_system,
    partnerId: row.partner_id,
    description: row.description,
    ownerCompanyId: row.owner_company_id,
    ownerCaFirmId: row.owner_ca_firm_id,
    basedOnRoleId: row.based_on_role_id,
    version: row.version,
  };
}

/** The role row, locked FOR UPDATE: two concurrent edits of one role serialise here. */
export async function lockRoleById(client: PoolClient, roleId: string): Promise<RoleRow | null> {
  const { rows } = await client.query<RoleSqlRow>(
    `SELECT ${ROLE_COLUMNS} FROM roles r WHERE r.id = $1 FOR UPDATE`,
    [roleId],
  );
  return rows[0] ? toRole(rows[0]) : null;
}

/**
 * Shared lock on the role row: a grant or revoke of this role waits for an
 * in-flight edit of its permissions (which holds FOR UPDATE) and then reads the
 * edited set, instead of authorising against keys that are about to change.
 */
export async function shareLockRole(client: PoolClient, roleId: string): Promise<void> {
  await client.query('SELECT 1 FROM roles WHERE id = $1 FOR SHARE', [roleId]);
}

/** Every assignment of the role, locked FOR UPDATE in id order, so a concurrent grant/revoke waits for this edit. */
export async function lockAssignmentsOfRole(client: PoolClient, roleId: string): Promise<AssignmentScope[] & { ids: string[] }> {
  const { rows } = await client.query<{ id: string; user_id: string; scope_type: ScopeType; scope_id: string | null }>(
    `SELECT id, user_id, scope_type, scope_id FROM user_role_assignments WHERE role_id = $1 ORDER BY id FOR UPDATE`,
    [roleId],
  );
  const scopes = rows.map((row) => ({ userId: row.user_id, scopeType: row.scope_type, scopeId: row.scope_id }));
  return Object.assign(scopes, { ids: rows.map((row) => row.id) });
}

/** Ids of the role's own assignments at exactly one scope (already locked by the caller). */
export async function assignmentIdsOfRoleAt(
  client: PoolClient,
  roleId: string,
  scopeType: ScopeType,
  scopeId: string | null,
): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT id FROM user_role_assignments WHERE role_id = $1 AND scope_type = $2 AND scope_id IS NOT DISTINCT FROM $3`,
    [roleId, scopeType, scopeId],
  );
  return rows.map((row) => row.id);
}

export async function getPermissionIdsByKeysTx(client: PoolClient, keys: PermissionKey[]): Promise<string[]> {
  if (keys.length === 0) return [];
  const { rows } = await client.query<{ id: string }>('SELECT id FROM permissions WHERE key = ANY($1::text[])', [keys]);
  return rows.map((row) => row.id);
}

/** Replace the role's exact grant set on the request client. */
export async function replaceRolePermissionsTx(client: PoolClient, roleId: string, permissionIds: string[]): Promise<void> {
  await client.query('DELETE FROM role_permissions WHERE role_id = $1', [roleId]);
  if (permissionIds.length > 0) {
    await client.query('INSERT INTO role_permissions (role_id, permission_id) SELECT $1, unnest($2::uuid[])', [roleId, permissionIds]);
  }
  await client.query('UPDATE roles SET updated_at = now() WHERE id = $1', [roleId]);
}

/** Every distinct (user, scope) combination currently holding this role — used to invalidate every cache entry a permission change affects. */
export async function getAssignmentScopesForRole(roleId: string): Promise<AssignmentScope[]> {
  return db
    .selectDistinct({
      userId: userRoleAssignments.userId,
      scopeType: userRoleAssignments.scopeType,
      scopeId: userRoleAssignments.scopeId,
    })
    .from(userRoleAssignments)
    .where(eq(userRoleAssignments.roleId, roleId));
}

/**
 * The effective permission set for a user in one scope (T-0601 D4): the
 * permissions of the roles they hold at EXACTLY this scope. There is no
 * platform union: a platform role does not leak its keys into a company where
 * the caller was admitted through a different assignment. Containment checks
 * ("platform reaches everywhere") stay in `hasReachableScope`.
 */
export async function getEffectivePermissionKeys(
  userId: string,
  scopeType: ScopeType,
  scopeId: string | null,
): Promise<PermissionKey[]> {
  const rows = await db
    .selectDistinct({ key: permissions.key })
    .from(userRoleAssignments)
    .innerJoin(roles, eq(roles.id, userRoleAssignments.roleId))
    .innerJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
    .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
    .where(and(eq(userRoleAssignments.userId, userId), exactScopeCondition(scopeType, scopeId)));

  return rows.map((row) => row.key as PermissionKey).sort();
}

/** The distinct scopes the user holds at least one role in (exact, no expansion). */
export async function listDistinctAssignmentScopes(userId: string): Promise<{ scopeType: ScopeType; scopeId: string | null }[]> {
  return db
    .selectDistinct({ scopeType: userRoleAssignments.scopeType, scopeId: userRoleAssignments.scopeId })
    .from(userRoleAssignments)
    .where(eq(userRoleAssignments.userId, userId));
}

/**
 * Whether the key is held in AT LEAST ONE of the caller's assignment scopes
 * (T-0601 D7, `scopeIndependent` routes). Necessary, never sufficient: the
 * service still checks the key against each target's own `via` set.
 */
export async function holdsKeyInAnyScope(userId: string, key: PermissionKey): Promise<boolean> {
  const rows = await db
    .select({ id: userRoleAssignments.id })
    .from(userRoleAssignments)
    .innerJoin(rolePermissions, eq(rolePermissions.roleId, userRoleAssignments.roleId))
    .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
    .where(and(eq(userRoleAssignments.userId, userId), eq(permissions.key, key)))
    .limit(1);
  return rows.length > 0;
}

// ------------------------------------------------------------ T-0702 members

type MemberAssignmentSqlRow = {
  assignment_id: string;
  user_id: string;
  role_id: string;
  slug: string;
  name: string;
  created_at: Date;
  permission_keys: string[];
};

const MEMBER_ASSIGNMENT_SELECT = `
  SELECT ura.id AS assignment_id, ura.user_id, ura.role_id, r.slug, r.name, ura.created_at,
         COALESCE(ARRAY(SELECT p.key FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id
                         WHERE rp.role_id = ura.role_id ORDER BY p.key), '{}') AS permission_keys
    FROM user_role_assignments ura
    JOIN roles r ON r.id = ura.role_id`;

function toMemberAssignment(row: MemberAssignmentSqlRow) {
  return {
    assignmentId: row.assignment_id,
    userId: row.user_id,
    roleId: row.role_id,
    slug: row.slug,
    name: row.name,
    createdAt: row.created_at,
    permissionKeys: row.permission_keys,
  };
}

export async function listAssignmentsAt(client: PoolClient, scopeType: ScopeType, scopeId: string | null, userId?: string) {
  const { rows } = await client.query<MemberAssignmentSqlRow>(
    `${MEMBER_ASSIGNMENT_SELECT}
      WHERE ura.scope_type = $1 AND ura.scope_id IS NOT DISTINCT FROM $2
        AND ($3::uuid IS NULL OR ura.user_id = $3::uuid)
      ORDER BY r.name, ura.id`,
    [scopeType, scopeId, userId ?? null],
  );
  return rows.map(toMemberAssignment);
}

export async function lockAssignmentsAt(client: PoolClient, userId: string, scopeType: ScopeType, scopeId: string | null) {
  // FOR UPDATE cannot combine with the aggregate sub-select's join order, so lock the rows first, then read them.
  await client.query(
    `SELECT id FROM user_role_assignments
      WHERE user_id = $1 AND scope_type = $2 AND scope_id IS NOT DISTINCT FROM $3
      ORDER BY id FOR UPDATE`,
    [userId, scopeType, scopeId],
  );
  return listAssignmentsAt(client, scopeType, scopeId, userId);
}

export async function getRolesByIdsTx(client: PoolClient, roleIds: string[]): Promise<RoleRow[]> {
  if (roleIds.length === 0) return [];
  const { rows } = await client.query<RoleSqlRow>(`SELECT ${ROLE_COLUMNS} FROM roles r WHERE r.id = ANY($1::uuid[])`, [roleIds]);
  return rows.map(toRole);
}

/**
 * Roles that can be used at one scope: the platform's, its partner's (`partnerId`), and the ones that company or firm
 * made itself (`scopeId`; null leaves those out). Never another company's or firm's.
 */
export async function listRolesForScopeType(
  client: PoolClient,
  scopeType: ScopeType,
  scopeId: string | null,
  partnerId: string | null,
): Promise<{ role: RoleRow; permissionKeys: string[] }[]> {
  const { rows } = await client.query<RoleSqlRow & { permission_keys: string[] }>(
    `SELECT ${ROLE_COLUMNS},
            COALESCE(ARRAY(SELECT p.key FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id
                            WHERE rp.role_id = r.id), '{}') AS permission_keys
       FROM roles r
      WHERE r.scope_type = $1 AND (r.partner_id IS NULL OR r.partner_id = $3::uuid)
        AND (COALESCE(r.owner_company_id, r.owner_ca_firm_id) IS NULL OR COALESCE(r.owner_company_id, r.owner_ca_firm_id) = $2::uuid)
      ORDER BY r.is_system DESC, r.name`,
    [scopeType, scopeId, partnerId],
  );
  return rows.map((row) => ({ role: toRole(row), permissionKeys: row.permission_keys }));
}


// ------------------------------------------------------------ M48 custom roles

export interface NewRole {
  scopeType: ScopeType;
  scopeId: string;
  name: string;
  slug: string;
  description: string | null;
  basedOnRoleId: string | null;
}

/** Null when that company or firm already has a role of this name. */
export async function insertOwnedRole(client: PoolClient, input: NewRole): Promise<RoleRow | null> {
  const { rows } = await client.query<RoleSqlRow>(
    `INSERT INTO roles AS r (name, slug, scope_type, description, based_on_role_id, owner_company_id, owner_ca_firm_id)
     VALUES ($1, $2, $3::scope_type, $4, $5, CASE WHEN $3::scope_type = 'company' THEN $6::uuid END, CASE WHEN $3::scope_type = 'ca_firm' THEN $6::uuid END)
     ON CONFLICT DO NOTHING
     RETURNING ${ROLE_COLUMNS}`,
    [input.name, input.slug, input.scopeType, input.description, input.basedOnRoleId, input.scopeId],
  );
  return rows[0] ? toRole(rows[0]) : null;
}

/** False when the new name is taken in the same company or firm. The caller holds the row lock. */
export async function updateOwnedRole(client: PoolClient, roleId: string, name: string, description: string | null): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE roles r SET name = $2, description = $3, version = version + 1, updated_at = now()
      WHERE r.id = $1
        AND NOT EXISTS (SELECT 1 FROM roles o WHERE o.id <> r.id AND lower(o.name) = lower($2)
                          AND o.owner_company_id IS NOT DISTINCT FROM r.owner_company_id
                          AND o.owner_ca_firm_id IS NOT DISTINCT FROM r.owner_ca_firm_id)`,
    [roleId, name, description],
  );
  return rowCount === 1;
}

export async function deleteRole(client: PoolClient, roleId: string): Promise<void> {
  await client.query('DELETE FROM roles WHERE id = $1 AND NOT is_system', [roleId]);
}

export async function listBlockedRoleIds(client: PoolClient, partnerId: string): Promise<string[]> {
  const { rows } = await client.query<{ role_id: string }>('SELECT role_id FROM partner_blocked_roles WHERE partner_id = $1', [partnerId]);
  return rows.map((r) => r.role_id);
}

export async function replaceBlockedRoles(client: PoolClient, partnerId: string, roleIds: string[], actorUserId: string): Promise<void> {
  await client.query('DELETE FROM partner_blocked_roles WHERE partner_id = $1 AND role_id <> ALL($2::uuid[])', [partnerId, roleIds]);
  await client.query(
    `INSERT INTO partner_blocked_roles (partner_id, role_id, created_by) SELECT $1, unnest($2::uuid[]), $3 ON CONFLICT DO NOTHING`,
    [partnerId, roleIds, actorUserId],
  );
}

export async function listAssignmentsOf(client: PoolClient, userId: string): Promise<{ scopeType: ScopeType; scopeId: string | null; slug: string }[]> {
  const { rows } = await client.query<{ scope_type: ScopeType; scope_id: string | null; slug: string }>(
    `SELECT a.scope_type, a.scope_id, r.slug FROM user_role_assignments a JOIN roles r ON r.id = a.role_id WHERE a.user_id = $1`,
    [userId],
  );
  return rows.map((r) => ({ scopeType: r.scope_type, scopeId: r.scope_id, slug: r.slug }));
}
