import { and, eq, isNull } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import {
  allPermissionKeys,
  assertMatrixIsComplete,
  permissionsForRole,
  SYSTEM_ROLES,
  type Action,
  type Module,
} from './permission-matrix.js';
import { permissions, rolePermissions, roles } from '../schema/index.js';
import type * as schema from '../schema/index.js';

export type SeedDb = NodePgDatabase<typeof schema>;

export interface SeedRbacResult {
  permissions: number;
  roles: number;
  rolePermissions: number;
}

/**
 * Seeds every permission key (`allPermissionKeys()`), the 16 system roles
 * (`SYSTEM_ROLES`) and their `role_permissions` grants (`permissionsForRole`)
 * from the permission matrix (T-0203). Idempotent — safe to re-run; running
 * it twice leaves the same rows in place, not duplicates.
 *
 * `roles.slug` is unique together with `partner_id` (db/schema/rbac.ts), but
 * an ordinary Postgres unique index does not treat two NULL `partner_id`
 * values as equal, so `ON CONFLICT` cannot target that index for system
 * roles (`partner_id` is always null for them). Roles are reconciled with an
 * explicit select-then-insert-or-update instead — see `seedRoles` below.
 */
export async function seedRbac(db: SeedDb): Promise<SeedRbacResult> {
  // Fail loudly before writing anything if the matrix itself doesn't hold together.
  assertMatrixIsComplete();

  await seedPermissions(db);
  const roleIdBySlug = await seedRoles(db);
  const rolePermissionCount = await seedRolePermissions(db, roleIdBySlug);

  return {
    permissions: allPermissionKeys().length,
    roles: SYSTEM_ROLES.length,
    rolePermissions: rolePermissionCount,
  };
}

async function seedPermissions(db: SeedDb): Promise<void> {
  const rows = allPermissionKeys().map((key) => {
    const [module, action] = key.split('.') as [Module, Action];
    return { key, module, action, description: `${action} access to the ${module} module.` };
  });

  // `key` is derived from (module, action) and never changes independently
  // of it, so on conflict there is nothing to update — just skip the row.
  await db.insert(permissions).values(rows).onConflictDoNothing({ target: permissions.key });
}

async function seedRoles(db: SeedDb): Promise<Map<string, string>> {
  const roleIdBySlug = new Map<string, string>();

  for (const role of SYSTEM_ROLES) {
    const existing = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.slug, role.slug), isNull(roles.partnerId)))
      .limit(1);

    if (existing[0]) {
      await db
        .update(roles)
        .set({
          name: role.name,
          scopeType: role.scopeType,
          description: role.description,
          isSystem: true,
          updatedAt: new Date(),
        })
        .where(eq(roles.id, existing[0].id));
      roleIdBySlug.set(role.slug, existing[0].id);
      continue;
    }

    const [inserted] = await db
      .insert(roles)
      .values({
        name: role.name,
        slug: role.slug,
        scopeType: role.scopeType,
        description: role.description,
        isSystem: true,
        partnerId: null,
      })
      .returning({ id: roles.id });
    if (!inserted) throw new Error(`Insert into roles returned no row for "${role.slug}".`);
    roleIdBySlug.set(role.slug, inserted.id);
  }

  return roleIdBySlug;
}

async function seedRolePermissions(db: SeedDb, roleIdBySlug: Map<string, string>): Promise<number> {
  const permissionRows = await db.select({ id: permissions.id, key: permissions.key }).from(permissions);
  const permissionIdByKey = new Map(permissionRows.map((row) => [row.key, row.id]));

  let total = 0;

  for (const role of SYSTEM_ROLES) {
    const roleId = roleIdBySlug.get(role.slug);
    if (!roleId) {
      // Unreachable: seedRoles just populated every slug in SYSTEM_ROLES.
      throw new Error(`Role "${role.slug}" was not seeded before its permissions.`);
    }

    const keys = permissionsForRole(role.slug);
    const permissionIds = keys.map((key) => {
      const id = permissionIdByKey.get(key);
      if (!id) {
        throw new Error(`Permission "${key}" (required by role "${role.slug}") was not found in the permissions table.`);
      }
      return id;
    });

    // Full reconciliation, not insert-missing: whatever the matrix says now
    // becomes the role's exact grant set, so a matrix edit is reflected on
    // the next seed run rather than only ever adding permissions.
    await db.transaction(async (tx) => {
      await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId));
      if (permissionIds.length > 0) {
        await tx.insert(rolePermissions).values(permissionIds.map((permissionId) => ({ roleId, permissionId })));
      }
    });

    total += permissionIds.length;
  }

  return total;
}
