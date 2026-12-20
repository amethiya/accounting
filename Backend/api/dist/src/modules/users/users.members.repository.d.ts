import type { PoolClient } from 'pg';
/**
 * Data access for the per-scope membership records this module owns
 * (`company_memberships`, `ca_firm_memberships`). No business rules, and no
 * assignment or user queries: those tables belong to rbac and auth (rule 12).
 *
 * Both tables share a shape, so one set of functions serves both. The table
 * and column names come from the fixed map below, never from input.
 */
export type MembershipKind = 'company' | 'ca_firm';
export interface MembershipRow {
    userId: string;
    status: 'active' | 'deactivated';
    deactivatedAt: Date | null;
    deactivatedBy: string | null;
    previousRoleIds: string[];
    createdAt: Date;
}
/** Membership rows of one scope (optionally one user's). RLS keeps other tenants out regardless. */
export declare function listMemberships(client: PoolClient, kind: MembershipKind, scopeId: string, userId?: string): Promise<MembershipRow[]>;
/** The row, locked FOR UPDATE: a concurrent deactivate / reactivate of one person serialises here. */
export declare function lockMembership(client: PoolClient, kind: MembershipKind, scopeId: string, userId: string): Promise<MembershipRow | null>;
/** Marks the person deactivated and stores the role snapshot, creating the row for a legacy grant that never had one. */
export declare function markDeactivated(client: PoolClient, kind: MembershipKind, scopeId: string, userId: string, deactivatedBy: string, previousRoleIds: string[]): Promise<void>;
/**
 * Marks the person an active member, clearing any deactivation snapshot. Creates
 * the row when there is none yet: a person joining through an invitation
 * (T-0703) has no membership record until they accept.
 */
export declare function markActive(client: PoolClient, kind: MembershipKind, scopeId: string, userId: string): Promise<void>;
