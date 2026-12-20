import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import { type ScopeType } from './permission-matrix.js';
import type * as schema from '../schema/index.js';
export type SeedDb = NodePgDatabase<typeof schema>;
export interface SeedDemoResult {
    partners: number;
    caFirms: number;
    companies: number;
    users: number;
    memberships: number;
    assignments: number;
}
/**
 * A small, deterministic demo dataset: one partner, one CA firm, two
 * companies, and one user per system role holding that role in a sensible
 * scope — so the RBAC matrix suite (T-0207) and manual testing have
 * something real to exercise (T-0203).
 *
 * Idempotent: every row is looked up by a natural key before insert, so
 * re-running produces the same rows rather than duplicates (see
 * seed-rbac.ts's comment on why `roles` needs the same select-first
 * treatment instead of `ON CONFLICT` — `user_role_assignments.scope_id` has
 * the identical NULL-uniqueness gap for platform-scoped assignments).
 *
 * Company-scoped demo users are placed in Company A only, so a manual tester
 * (or T-0207) can still use Company B to exercise cross-tenant isolation.
 * Every demo user gets the same fixed, dev-only password (`DEMO_PASSWORD`
 * below, in `ensureDemoUser`) and `status: 'active'` — see that constant's
 * comment for why this stands in for a real invite/registration flow.
 */
/**
 * `pool` is the SAME owner-role pool `db` (drizzle) is built on — passed
 * separately because `mastersService.provisionCompanyDefaults` takes a raw
 * `pg.PoolClient`, not a drizzle handle. Both demo companies are provisioned
 * with the T-0301 default chart of accounts/tax rates/expense categories,
 * so anyone poking at the demo dataset sees the real masters shape, not an
 * empty one.
 */
export declare function seedDemo(db: SeedDb, pool: Pool): Promise<SeedDemoResult>;
export declare function roleIdOf(db: SeedDb, slug: string): Promise<string>;
export declare function userIdOf(db: SeedDb, slug: string): Promise<string>;
export declare function ensureDemoUser(db: SeedDb, slug: string, name: string): Promise<string>;
export declare function ensureMembership(db: SeedDb, userId: string, companyId: string): Promise<void>;
export declare function ensureAssignment(db: SeedDb, input: {
    userId: string;
    roleId: string;
    scopeType: ScopeType;
    scopeId: string | null;
}): Promise<void>;
