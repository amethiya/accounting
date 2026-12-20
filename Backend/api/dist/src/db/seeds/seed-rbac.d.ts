import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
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
export declare function seedRbac(db: SeedDb): Promise<SeedRbacResult>;
