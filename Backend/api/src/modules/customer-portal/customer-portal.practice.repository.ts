import { PORTAL_UPLOAD_KINDS } from '@books/shared';
import type { CustomerSize, PortalAccess, PortalKindCounts, PracticeCustomerListQuery, PracticeCustomerListResponse, PracticeCustomerView } from '@books/shared';
import type { PoolClient } from 'pg';

import { REACH, reachOf, type FirmScope } from './customer-portal.uploads.repository.js';
import { escapeLike } from '../../lib/sql.js';

/** SQL for the firm's list of customers and the logins it gave out (0077). No business rules. */

// ----------------------------------------------------------------- customers

const SENT = PORTAL_UPLOAD_KINDS.map((k) => `count(*) FILTER (WHERE u.period = $3 AND u.kind = '${k}')::int AS ${k}`).join(', ');

/** One row per customer in reach. `$1`, `$2` = reach, `$3` = the month. People who can sign in hold a role at the company. */
const CUSTOMERS = `WITH reach AS (${REACH}),
  papers AS (
    SELECT u.company_id, count(*) FILTER (WHERE u.status = 'new')::int AS new_papers, max(u.created_at) AS last_paper, count(*) FILTER (WHERE u.period = $3)::int AS sent, ${SENT}
      FROM customer_uploads u WHERE u.deleted_at IS NULL AND u.company_id IN (SELECT company_id FROM reach) GROUP BY u.company_id
  ),
  people AS (
    SELECT a.scope_id AS company_id, count(DISTINCT a.user_id)::int AS logins, max(p.last_login_at) AS last_sign_in
      FROM user_role_assignments a JOIN users p ON p.id = a.user_id AND p.status = 'active'
     WHERE a.scope_type = 'company' AND a.scope_id IN (SELECT company_id FROM reach) GROUP BY a.scope_id
  ),
  customers AS (
    SELECT c.id, c.name, c.gstin, e.size, COALESCE(w.logins, 0) AS logins, w.last_sign_in, COALESCE(s.new_papers, 0) AS new_papers, s.last_paper, COALESCE(s.sent, 0) AS sent,
           ${PORTAL_UPLOAD_KINDS.map((k) => `COALESCE(s.${k}, 0) AS ${k}`).join(', ')}
      FROM reach r
      JOIN companies c ON c.id = r.company_id
      JOIN ca_firm_clients e ON e.ca_firm_id = $1::uuid AND e.company_id = r.company_id
      LEFT JOIN papers s ON s.company_id = r.company_id
      LEFT JOIN people w ON w.company_id = r.company_id
  )`;

const SHOW = { new_papers: 'new_papers > 0', nothing_sent: 'sent = 0', no_login: 'logins = 0' } as const;
const ORDER = {
  name: 'lower(name), id',
  newest: 'last_paper DESC NULLS LAST, lower(name), id',
  most_new: 'new_papers DESC, lower(name), id',
} as const;

type CustomerDb = PortalKindCounts & {
  id: string;
  name: string;
  gstin: string | null;
  size: CustomerSize | null;
  logins: number;
  last_sign_in: Date | null;
  new_papers: number;
  last_paper: Date | null;
};

export async function listCustomers(
  client: PoolClient,
  s: FirmScope,
  q: PracticeCustomerListQuery,
): Promise<{ rows: PracticeCustomerView[]; total: number; totals: PracticeCustomerListResponse['totals'] }> {
  const params: unknown[] = [...reachOf(s), q.period];
  const where: string[] = ['true'];
  if (q.search) {
    params.push(`%${escapeLike(q.search)}%`);
    where.push(`(name ILIKE $${params.length} OR gstin ILIKE $${params.length})`);
  }
  if (q.size === 'unset') where.push('size IS NULL');
  else if (q.size) {
    params.push(q.size);
    where.push(`size = $${params.length}`);
  }
  if (q.show) where.push(SHOW[q.show]);
  const filter = where.join(' AND ');

  const sums = await client.query<{ total: number; customers: number; newPapers: number; withNewPapers: number; nothingSent: number; noLogin: number }>(
    `${CUSTOMERS} SELECT count(*) FILTER (WHERE ${filter})::int AS total, count(*)::int AS customers, COALESCE(sum(new_papers), 0)::int AS "newPapers",
       count(*) FILTER (WHERE ${SHOW.new_papers})::int AS "withNewPapers", count(*) FILTER (WHERE ${SHOW.nothing_sent})::int AS "nothingSent",
       count(*) FILTER (WHERE ${SHOW.no_login})::int AS "noLogin" FROM customers`,
    params,
  );
  const { total, ...totals } = sums.rows[0]!;
  const { rows } = await client.query<CustomerDb>(
    `${CUSTOMERS} SELECT * FROM customers WHERE ${filter} ORDER BY ${ORDER[q.sort]} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, q.pageSize, (q.page - 1) * q.pageSize],
  );
  return {
    rows: rows.map((r) => ({
      id: r.id,
      name: r.name,
      gstin: r.gstin,
      size: r.size,
      logins: r.logins,
      lastSignInAt: r.last_sign_in?.toISOString() ?? null,
      newPapers: r.new_papers,
      sent: { sales_bill: r.sales_bill, purchase_bill: r.purchase_bill, expense: r.expense, bank_statement: r.bank_statement, other: r.other },
      lastPaperAt: r.last_paper?.toISOString() ?? null,
    })),
    total,
    totals,
  };
}

/** The ones of `companyIds` this person can reach. */
export async function reachable(client: PoolClient, s: FirmScope, companyIds: string[]): Promise<Set<string>> {
  const { rows } = await client.query<{ company_id: string }>(`SELECT x.company_id FROM (${REACH}) x WHERE x.company_id = ANY($3::uuid[])`, [...reachOf(s), companyIds]);
  return new Set(rows.map((r) => r.company_id));
}

export async function listReach(client: PoolClient, s: FirmScope): Promise<string[]> {
  const { rows } = await client.query<{ company_id: string }>(REACH, reachOf(s));
  return rows.map((r) => r.company_id);
}

export async function setSize(client: PoolClient, firmId: string, companyIds: string[], size: CustomerSize | null): Promise<number> {
  const { rowCount } = await client.query(
    `UPDATE ca_firm_clients SET size = $3 WHERE ca_firm_id = $1 AND company_id = ANY($2::uuid[]) AND status = 'active'`,
    [firmId, companyIds, size],
  );
  return rowCount ?? 0;
}

// -------------------------------------------------------------------- logins

export interface LoginRow {
  id: string;
  companyId: string;
  userId: string;
  access: PortalAccess;
  fullName: string;
  email: string;
  passwordExpiresAt: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
}
type LoginDb = {
  id: string; company_id: string; user_id: string; access: PortalAccess; full_name: string; email: string;
  password_expires_at: Date | null; last_login_at: Date | null; created_at: Date;
};
const LOGIN = `SELECT l.id, l.company_id, l.user_id, l.access, p.full_name, p.email, p.password_expires_at, p.last_login_at, l.created_at
   FROM portal_logins l JOIN users p ON p.id = l.user_id`;
const toLogin = (r: LoginDb): LoginRow => ({
  id: r.id,
  companyId: r.company_id,
  userId: r.user_id,
  access: r.access,
  fullName: r.full_name,
  email: r.email,
  passwordExpiresAt: r.password_expires_at,
  lastLoginAt: r.last_login_at,
  createdAt: r.created_at,
});

export async function listLogins(client: PoolClient, firmId: string, companyId: string): Promise<LoginRow[]> {
  const { rows } = await client.query<LoginDb>(`${LOGIN} WHERE l.ca_firm_id = $1 AND l.company_id = $2 ORDER BY l.created_at, l.id`, [firmId, companyId]);
  return rows.map(toLogin);
}

/** Locks the login and the account behind it, so two changes to one person take turns. */
export async function lockLogin(client: PoolClient, firmId: string, id: string): Promise<LoginRow | null> {
  const { rows } = await client.query<LoginDb>(`${LOGIN} WHERE l.ca_firm_id = $1 AND l.id = $2 FOR UPDATE`, [firmId, id]);
  return rows[0] ? toLogin(rows[0]) : null;
}

/** Every company this firm gave this person a login to, whoever still looks after it (RLS keeps only the current ones). */
export async function companiesGiven(client: PoolClient, firmId: string, userId: string): Promise<Map<string, PortalAccess>> {
  const { rows } = await client.query<{ company_id: string; access: PortalAccess }>('SELECT company_id, access FROM portal_logins WHERE ca_firm_id = $1 AND user_id = $2', [firmId, userId]);
  return new Map(rows.map((r) => [r.company_id, r.access]));
}

export async function insertLogin(client: PoolClient, l: { companyId: string; userId: string; firmId: string; access: PortalAccess; createdBy: string; newPassword: boolean }): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO portal_logins (company_id, user_id, ca_firm_id, access, created_by, password_set_at)
     VALUES ($1, $2, $3, $4, $5, CASE WHEN $6::boolean THEN now() END) RETURNING id`,
    [l.companyId, l.userId, l.firmId, l.access, l.createdBy, l.newPassword],
  );
  return rows[0]!.id;
}

export async function touchPassword(client: PoolClient, id: string): Promise<void> {
  await client.query('UPDATE portal_logins SET password_set_at = now(), updated_at = now() WHERE id = $1', [id]);
}
