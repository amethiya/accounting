import type { PoolClient } from 'pg';

/**
 * Data access for the per-scope membership records this module owns
 * (`company_memberships`, `ca_firm_memberships`, `partner_memberships`, `platform_memberships`). No business rules, and no
 * assignment or user queries: those tables belong to rbac and auth (rule 12).
 *
 * The tables share a shape, so one set of functions serves all four. The table
 * and column names come from the fixed map below, never from input.
 */

export type MembershipKind = 'company' | 'ca_firm' | 'partner' | 'platform';

/** The platform is one scope with no id; its rows carry the constant scope type instead. */
export const PLATFORM_SCOPE_KEY = 'platform';

const TARGET: Record<MembershipKind, { table: string; scopeColumn: string; conflict: string }> = {
  company: { table: 'company_memberships', scopeColumn: 'company_id', conflict: 'user_id, company_id' },
  ca_firm: { table: 'ca_firm_memberships', scopeColumn: 'ca_firm_id', conflict: 'ca_firm_id, user_id' },
  partner: { table: 'partner_memberships', scopeColumn: 'partner_id', conflict: 'partner_id, user_id' },
  platform: { table: 'platform_memberships', scopeColumn: 'scope_type', conflict: 'scope_type, user_id' },
};

export interface MembershipRow {
  userId: string;
  status: 'active' | 'deactivated';
  deactivatedAt: Date | null;
  deactivatedBy: string | null;
  previousRoleIds: string[];
  createdAt: Date;
}

interface MembershipSqlRow {
  user_id: string;
  status: 'active' | 'deactivated';
  deactivated_at: Date | null;
  deactivated_by: string | null;
  previous_role_ids: string[];
  created_at: Date;
}

const COLUMNS = 'user_id, status, deactivated_at, deactivated_by, previous_role_ids, created_at';

function toRow(row: MembershipSqlRow): MembershipRow {
  return {
    userId: row.user_id,
    status: row.status,
    deactivatedAt: row.deactivated_at,
    deactivatedBy: row.deactivated_by,
    previousRoleIds: row.previous_role_ids,
    createdAt: row.created_at,
  };
}

/** Membership rows of one scope (optionally one user's). RLS keeps other tenants out regardless. */
export async function listMemberships(client: PoolClient, kind: MembershipKind, scopeId: string, userId?: string): Promise<MembershipRow[]> {
  const { table, scopeColumn } = TARGET[kind];
  const { rows } = await client.query<MembershipSqlRow>(
    `SELECT ${COLUMNS} FROM ${table} WHERE ${scopeColumn} = $1 AND ($2::uuid IS NULL OR user_id = $2::uuid)`,
    [scopeId, userId ?? null],
  );
  return rows.map(toRow);
}

/** The row, locked FOR UPDATE: a concurrent deactivate / reactivate of one person serialises here. */
export async function lockMembership(client: PoolClient, kind: MembershipKind, scopeId: string, userId: string): Promise<MembershipRow | null> {
  const { table, scopeColumn } = TARGET[kind];
  const { rows } = await client.query<MembershipSqlRow>(
    `SELECT ${COLUMNS} FROM ${table} WHERE ${scopeColumn} = $1 AND user_id = $2 FOR UPDATE`,
    [scopeId, userId],
  );
  return rows[0] ? toRow(rows[0]) : null;
}

/** Marks the person deactivated and stores the role snapshot, creating the row for a legacy grant that never had one. */
export async function markDeactivated(
  client: PoolClient,
  kind: MembershipKind,
  scopeId: string,
  userId: string,
  deactivatedBy: string,
  previousRoleIds: string[],
): Promise<void> {
  const { table, scopeColumn, conflict } = TARGET[kind];
  await client.query(
    `INSERT INTO ${table} (${scopeColumn}, user_id, status, deactivated_at, deactivated_by, previous_role_ids)
     VALUES ($1, $2, 'deactivated', now(), $3, $4::uuid[])
     ON CONFLICT (${conflict})
     DO UPDATE SET status = 'deactivated', deactivated_at = now(), deactivated_by = EXCLUDED.deactivated_by,
                   previous_role_ids = EXCLUDED.previous_role_ids, updated_at = now()`,
    [scopeId, userId, deactivatedBy, previousRoleIds],
  );
}

/**
 * Marks the person an active member, clearing any deactivation snapshot. Creates
 * the row when there is none yet: a person joining through an invitation
 * (T-0703) has no membership record until they accept.
 */
export async function markActive(client: PoolClient, kind: MembershipKind, scopeId: string, userId: string): Promise<void> {
  const { table, scopeColumn, conflict } = TARGET[kind];
  await client.query(
    `INSERT INTO ${table} (${scopeColumn}, user_id, status)
     VALUES ($1, $2, 'active')
     ON CONFLICT (${conflict})
     DO UPDATE SET status = 'active', deactivated_at = NULL, deactivated_by = NULL, previous_role_ids = '{}', updated_at = now()`,
    [scopeId, userId],
  );
}
