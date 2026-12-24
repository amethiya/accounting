import type { Engagement, AccessEntry, EngagementStatus, StaffMember } from '@books/shared';
import type { PoolClient } from 'pg';

import { escapeLike } from '../../lib/sql.js';

/**
 * Data access for engagements (`ca_firm_clients`) and their staff
 * (`ca_firm_client_staff`) — T-0601. Plain parameterised SQL on the request's
 * client, like the rest of the tenancy repository: no business rules here
 * (admission, who may do what, state machine) — those live in
 * `tenancy.engagements.service.ts`. The CALLER chooses the RLS session; every
 * read here is also constrained by an explicit firm or company id.
 */

const iso = (value: unknown): string => new Date(value as string | Date).toISOString();
const isoOrNull = (value: unknown): string | null => (value == null ? null : iso(value));

interface EngagementDbRow {
  id: string;
  ca_firm_id: string;
  firm_name: string;
  company_id: string;
  company_name: string;
  company_gstin: string | null;
  status: EngagementStatus;
  is_managing: boolean;
  assigned_at: string | Date;
  status_changed_at: string | Date | null;
  changed_by_id: string | null;
  changed_by_name: string | null;
  staff: StaffMember[];
  total?: string;
}

const ENGAGEMENT_SELECT = `
  e.id, e.ca_firm_id, f.name AS firm_name, e.company_id, c.name AS company_name, c.gstin AS company_gstin,
  e.status, (c.ca_firm_id IS NOT DISTINCT FROM e.ca_firm_id) AS is_managing,
  e.assigned_at, e.status_changed_at, e.status_changed_by AS changed_by_id, cu.full_name AS changed_by_name,
  COALESCE((
    SELECT jsonb_agg(jsonb_build_object('userId', s.user_id, 'fullName', su.full_name, 'email', su.email)
                     ORDER BY su.full_name, s.user_id)
      FROM ca_firm_client_staff s JOIN users su ON su.id = s.user_id
     WHERE s.engagement_id = e.id
  ), '[]'::jsonb) AS staff`;

const ENGAGEMENT_FROM = `
  FROM ca_firm_clients e
  JOIN ca_firms f ON f.id = e.ca_firm_id
  JOIN companies c ON c.id = e.company_id
  LEFT JOIN users cu ON cu.id = e.status_changed_by`;

function mapEngagement(row: EngagementDbRow): Engagement {
  return {
    id: row.id,
    caFirmId: row.ca_firm_id,
    caFirmName: row.firm_name,
    companyId: row.company_id,
    companyName: row.company_name,
    companyGstin: row.company_gstin,
    status: row.status,
    isManagingFirm: row.is_managing,
    assignedAt: iso(row.assigned_at),
    statusChangedAt: isoOrNull(row.status_changed_at),
    staff: row.staff,
  };
}

function mapAccess(row: EngagementDbRow): AccessEntry {
  return {
    engagementId: row.id,
    caFirmId: row.ca_firm_id,
    caFirmName: row.firm_name,
    status: row.status,
    isManagingFirm: row.is_managing,
    assignedAt: iso(row.assigned_at),
    statusChangedAt: isoOrNull(row.status_changed_at),
    statusChangedBy: row.changed_by_id ? { userId: row.changed_by_id, fullName: row.changed_by_name ?? '' } : null,
    staff: row.staff,
  };
}

// ---------------------------------------------------------------- engagements

export interface ListEngagementsFilter {
  /** Exactly one of firmId / companyId scopes the list. */
  firmId?: string;
  companyId?: string;
  status?: EngagementStatus | undefined;
  search?: string | undefined;
  /** Without firm-wide reach: only engagements this user is assigned to. */
  assignedToUserId?: string | undefined;
  sortColumn: string;
  sortDir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

async function listRows(client: PoolClient, filter: ListEngagementsFilter): Promise<{ rows: EngagementDbRow[]; total: number }> {
  const conditions: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, value: unknown): void => {
    params.push(value);
    conditions.push(sql.replace('?', `$${params.length}`));
  };
  if (filter.firmId) add('e.ca_firm_id = ?', filter.firmId);
  if (filter.companyId) add('e.company_id = ?', filter.companyId);
  if (filter.status) add('e.status = ?::engagement_status', filter.status);
  if (filter.assignedToUserId) {
    add('EXISTS (SELECT 1 FROM ca_firm_client_staff am WHERE am.engagement_id = e.id AND am.user_id = ?)', filter.assignedToUserId);
  }
  if (filter.search) {
    params.push(`%${escapeLike(filter.search)}%`);
    conditions.push(`(c.name ILIKE $${params.length} OR c.gstin ILIKE $${params.length} OR f.name ILIKE $${params.length})`);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  params.push(filter.pageSize, (filter.page - 1) * filter.pageSize);
  const { rows } = await client.query<EngagementDbRow>(
    `SELECT ${ENGAGEMENT_SELECT}, COUNT(*) OVER ()::text AS total ${ENGAGEMENT_FROM} ${where}
      ORDER BY ${filter.sortColumn} ${filter.sortDir}, e.id ASC
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  let total = rows[0] ? Number(rows[0].total) : 0;
  if (rows.length === 0 && filter.page > 1) {
    const counted = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count ${ENGAGEMENT_FROM} ${where}`,
      params.slice(0, params.length - 2),
    );
    total = Number(counted.rows[0]?.count ?? '0');
  }
  return { rows, total };
}

export async function listEngagements(client: PoolClient, filter: ListEngagementsFilter): Promise<{ rows: Engagement[]; total: number }> {
  const { rows, total } = await listRows(client, filter);
  return { rows: rows.map(mapEngagement), total };
}

export async function listAccessEntries(client: PoolClient, filter: ListEngagementsFilter): Promise<{ rows: AccessEntry[]; total: number }> {
  const { rows, total } = await listRows(client, filter);
  return { rows: rows.map(mapAccess), total };
}

export async function findEngagement(client: PoolClient, engagementId: string, scope: { firmId?: string; companyId?: string }): Promise<Engagement | null> {
  const row = await findRow(client, engagementId, scope);
  return row ? mapEngagement(row) : null;
}

export async function findAccessEntry(client: PoolClient, engagementId: string, scope: { companyId: string }): Promise<AccessEntry | null> {
  const row = await findRow(client, engagementId, scope);
  return row ? mapAccess(row) : null;
}

async function findRow(client: PoolClient, engagementId: string, scope: { firmId?: string; companyId?: string }): Promise<EngagementDbRow | null> {
  const params: unknown[] = [engagementId];
  const conditions = ['e.id = $1'];
  if (scope.firmId) {
    params.push(scope.firmId);
    conditions.push(`e.ca_firm_id = $${params.length}`);
  }
  if (scope.companyId) {
    params.push(scope.companyId);
    conditions.push(`e.company_id = $${params.length}`);
  }
  const { rows } = await client.query<EngagementDbRow>(
    `SELECT ${ENGAGEMENT_SELECT} ${ENGAGEMENT_FROM} WHERE ${conditions.join(' AND ')}`,
    params,
  );
  return rows[0] ?? null;
}

export interface EngagementPair {
  id: string;
  status: EngagementStatus;
}

export async function findEngagementByPair(client: PoolClient, firmId: string, companyId: string): Promise<EngagementPair | null> {
  const { rows } = await client.query<EngagementPair>(
    `SELECT id, status FROM ca_firm_clients WHERE ca_firm_id = $1 AND company_id = $2`,
    [firmId, companyId],
  );
  return rows[0] ?? null;
}

export async function insertEngagement(
  client: PoolClient,
  input: { firmId: string; companyId: string; partnerId: string | null; createdBy: string | null },
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO ca_firm_clients (ca_firm_id, company_id, partner_id, created_by)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [input.firmId, input.companyId, input.partnerId, input.createdBy],
  );
  const row = rows[0];
  if (!row) throw new Error('insertEngagement: INSERT ... RETURNING produced no row.');
  return row.id;
}

/** Moves an engagement to `status`. Returns false when no row matched (RLS or id). */
export async function setEngagementStatus(
  client: PoolClient,
  engagementId: string,
  status: EngagementStatus,
  changedBy: string | null,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE ca_firm_clients
        SET status = $2::engagement_status, status_changed_at = now(), status_changed_by = $3
      WHERE id = $1`,
    [engagementId, status, changedBy],
  );
  return (rowCount ?? 0) > 0;
}

/** Q-TEN-02: `companies.ca_firm_id` names the managing firm. Caller sets a session that may write `companies`. */
export async function setManagingFirm(client: PoolClient, companyId: string, firmId: string | null): Promise<void> {
  await client.query(`UPDATE companies SET ca_firm_id = $2, updated_at = now() WHERE id = $1`, [companyId, firmId]);
}

/** Sets the managing firm only when the company has none. Returns whether it changed. */
export async function setManagingFirmIfNone(client: PoolClient, companyId: string, firmId: string): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE companies SET ca_firm_id = $2, updated_at = now() WHERE id = $1 AND ca_firm_id IS NULL`,
    [companyId, firmId],
  );
  return (rowCount ?? 0) > 0;
}

/** Nulls the managing firm only if it is this firm. Returns whether it changed. */
export async function clearManagingFirmIf(client: PoolClient, companyId: string, firmId: string): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE companies SET ca_firm_id = NULL, updated_at = now() WHERE id = $1 AND ca_firm_id = $2`,
    [companyId, firmId],
  );
  return (rowCount ?? 0) > 0;
}

export async function managingFirmIs(client: PoolClient, companyId: string): Promise<string | null> {
  const { rows } = await client.query<{ ca_firm_id: string | null }>(`SELECT ca_firm_id FROM companies WHERE id = $1`, [companyId]);
  return rows[0]?.ca_firm_id ?? null;
}

// ---------------------------------------------------------------------- staff

export async function listStaffUserIds(client: PoolClient, engagementId: string): Promise<string[]> {
  const { rows } = await client.query<{ user_id: string }>(
    `SELECT user_id FROM ca_firm_client_staff WHERE engagement_id = $1`,
    [engagementId],
  );
  return rows.map((r) => r.user_id);
}

/** Replaces the staff set: removes users not listed, adds the new ones. Caller has validated membership. */
export async function replaceStaff(
  client: PoolClient,
  engagement: { id: string; caFirmId: string; companyId: string },
  userIds: string[],
  createdBy: string | null,
): Promise<void> {
  await client.query(`DELETE FROM ca_firm_client_staff WHERE engagement_id = $1 AND NOT (user_id = ANY($2::uuid[]))`, [
    engagement.id,
    userIds,
  ]);
  if (userIds.length === 0) return;
  await client.query(
    `INSERT INTO ca_firm_client_staff (engagement_id, ca_firm_id, company_id, user_id, created_by)
     SELECT $1, $2, $3, u, $5 FROM unnest($4::uuid[]) AS u
     ON CONFLICT (engagement_id, user_id) DO NOTHING`,
    [engagement.id, engagement.caFirmId, engagement.companyId, userIds, createdBy],
  );
}

// -------------------------------------------------------------------- members

/** Which of `userIds` hold a ca_firm role on `firmId`. */
export async function firmMemberUserIds(client: PoolClient, firmId: string, userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const { rows } = await client.query<{ user_id: string }>(
    `SELECT DISTINCT user_id FROM user_role_assignments
      WHERE scope_type = 'ca_firm' AND scope_id = $1 AND user_id = ANY($2::uuid[])`,
    [firmId, userIds],
  );
  return new Set(rows.map((r) => r.user_id));
}

export interface ClientProfile {
  financialYearStartMonth: number;
  staff: { id: string; name: string }[];
}

/** T-2621: per actively engaged client, its year's start month and who of the firm is put on it (people who left are not listed). */
export async function listClientProfiles(client: PoolClient, firmId: string): Promise<Map<string, ClientProfile>> {
  const { rows } = await client.query<{ company_id: string; start_month: number; staff: ClientProfile['staff'] }>(
    `SELECT e.company_id, c.financial_year_start_month AS start_month,
            COALESCE((SELECT jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name) ORDER BY u.full_name, u.id)
               FROM ca_firm_client_staff st JOIN users u ON u.id = st.user_id
              WHERE st.engagement_id = e.id
                AND EXISTS (SELECT 1 FROM user_role_assignments a WHERE a.user_id = u.id AND a.scope_type = 'ca_firm' AND a.scope_id = e.ca_firm_id)), '[]'::jsonb) AS staff
       FROM ca_firm_clients e
       JOIN companies c ON c.id = e.company_id
      WHERE e.ca_firm_id = $1::uuid AND e.status = 'active'`,
    [firmId],
  );
  return new Map(rows.map((r) => [r.company_id, { financialYearStartMonth: r.start_month, staff: r.staff }]));
}
