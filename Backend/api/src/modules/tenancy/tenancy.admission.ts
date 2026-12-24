import type { PoolClient } from 'pg';

import { setSessionVars, type SessionVars } from './tenancy.session.js';
import type { AdmissionVia, ScopeType } from '../../common/context.js';
import { escapeLike } from '../../lib/sql.js';

/**
 * T-0601 D2/D3/D11 — who may open a company's books, and through which
 * assignment. The ONLY place that decides company admission; the tenancy
 * plugin, `GET /companies` and `GET /companies/:id` all call it.
 *
 * Precedence, first match wins (ties inside a tier break by `scope_id`
 * ascending, so one (user, company) always has one deterministic answer):
 *   1. a company assignment on the company;
 *   2. a ca_firm assignment on firm F with an ACTIVE engagement (F, company),
 *      an active firm, and either firm-wide reach or a staff row for the user;
 *   3. a partner assignment on partner P where `companies.partner_id = P`, and
 *      the partner is active;
 *   4. a platform assignment.
 *
 * Firm-wide reach (D3) = the user's roles at exactly `ca_firm:F` include
 * `company.create`. It keys off the permission, not a role slug, so a cloned
 * role behaves the same way.
 *
 * Admission is NOT cached (D5): it is one indexed query per request, so
 * revoking an engagement or removing a staff row bites on the very next
 * request. It reads the permission rows from Postgres directly, not Redis.
 *
 * Everything here runs under a temporary PLATFORM session on the request's
 * transaction (D11): the tenancy tables are `FORCE ROW LEVEL SECURITY`, so a
 * bootstrap read needs one, and keeping the widened reads in this one file
 * keeps them auditable. The caller's real session variables are restored in a
 * `finally`, and every query is bound to the caller's own user id.
 */

/** Session variables that must be put back once a widened read finishes. */
export type RestoreVars = Pick<SessionVars, 'userId' | 'scopeType' | 'companyId' | 'partnerId' | 'caFirmId'>;

async function withPlatformRead<T>(client: PoolClient, restore: RestoreVars, fn: () => Promise<T>): Promise<T> {
  await setSessionVars(client, { userId: restore.userId, scopeType: 'platform', companyId: null, partnerId: null, caFirmId: null });
  let result: T;
  try {
    result = await fn();
  } catch (error) {
    // Postgres refuses every statement after a failed one, so the restore can fail too. Report the first error, not that one.
    await setSessionVars(client, restore).catch(() => undefined);
    throw error;
  }
  await setSessionVars(client, restore);
  return result;
}

/**
 * SQL fragment: user `$1` (or the column `userIdExpr`) has firm-wide reach on the firm whose id is the
 * column expression `firmIdExpr` (exact ca_firm scope, `company.create`).
 */
function firmWideSql(firmIdExpr: string, userIdExpr = '$1'): string {
  return `EXISTS (
    SELECT 1
      FROM user_role_assignments fw
      JOIN role_permissions fwrp ON fwrp.role_id = fw.role_id
      JOIN permissions fwp ON fwp.id = fwrp.permission_id
     WHERE fw.user_id = ${userIdExpr} AND fw.scope_type = 'ca_firm' AND fw.scope_id = ${firmIdExpr}
       AND fwp.key = 'company.create'
  )`;
}

/**
 * T-1101: firm-wide reach for user `userId` on firm `firmId`, read straight from Postgres (not the Redis
 * permission cache) with the SAME predicate admission uses, so the reach rule stays in this one file.
 */
export async function hasFirmWideReach(client: PoolClient, userId: string, firmId: string): Promise<boolean> {
  const { rows } = await client.query<{ wide: boolean }>(`SELECT ${firmWideSql('$2::uuid')} AS wide`, [userId, firmId]);
  return rows[0]?.wide === true;
}

export interface FirmPerson {
  userId: string;
  fullName: string;
  /** Reaches every client of the firm; otherwise only the clients in `companyIds`. */
  firmWide: boolean;
  companyIds: string[];
}

/**
 * T-2601: the people of a firm who hold `permission` there, and which clients each can reach. The same reach rule as
 * admission (firm-wide = `company.create` at the firm, else a staff row on an active engagement).
 */
export async function listFirmPeople(client: PoolClient, firmId: string, permission: string): Promise<FirmPerson[]> {
  const { rows } = await client.query<{ user_id: string; full_name: string; firm_wide: boolean; company_ids: string[] }>(
    `SELECT u.id AS user_id, u.full_name,
            bool_or(p.key = 'company.create') AS firm_wide,
            ARRAY(SELECT st.company_id::text
                    FROM ca_firm_client_staff st
                    JOIN ca_firm_clients e ON e.id = st.engagement_id AND e.status = 'active'
                   WHERE st.ca_firm_id = $1::uuid AND st.user_id = u.id) AS company_ids
       FROM user_role_assignments a
       JOIN users u ON u.id = a.user_id AND u.status = 'active'
       JOIN role_permissions rp ON rp.role_id = a.role_id
       JOIN permissions p ON p.id = rp.permission_id
      WHERE a.scope_type = 'ca_firm' AND a.scope_id = $1::uuid AND p.key IN ('company.create', $2)
      GROUP BY u.id, u.full_name
     HAVING bool_or(p.key = $2)
      ORDER BY u.full_name, u.id`,
    [firmId, permission],
  );
  return rows.map((r) => ({ userId: r.user_id, fullName: r.full_name, firmWide: r.firm_wide, companyIds: r.company_ids }));
}

export interface Admission {
  via: AdmissionVia;
}

export async function resolveCompanyAdmission(
  client: PoolClient,
  userId: string,
  companyId: string,
  restore: RestoreVars,
): Promise<Admission | null> {
  return withPlatformRead(client, restore, async () => {
    const { rows } = await client.query<{ scope_type: ScopeType; scope_id: string | null }>(
      `WITH cand AS (
         SELECT 1 AS prec, 'company'::text AS scope_type, $2::uuid AS scope_id
          WHERE EXISTS (
            SELECT 1 FROM user_role_assignments
             WHERE user_id = $1 AND scope_type = 'company' AND scope_id = $2
          )
         UNION ALL
         SELECT 2, 'ca_firm', f.id
           FROM (SELECT DISTINCT scope_id FROM user_role_assignments
                  WHERE user_id = $1 AND scope_type = 'ca_firm' AND scope_id IS NOT NULL) a
           JOIN ca_firms f ON f.id = a.scope_id AND f.status = 'active'
           JOIN ca_firm_clients e ON e.ca_firm_id = f.id AND e.company_id = $2 AND e.status = 'active'
          WHERE ${firmWideSql('f.id')}
             OR EXISTS (SELECT 1 FROM ca_firm_client_staff s WHERE s.engagement_id = e.id AND s.user_id = $1)
         UNION ALL
         SELECT 3, 'partner', p.id
           FROM (SELECT DISTINCT scope_id FROM user_role_assignments
                  WHERE user_id = $1 AND scope_type = 'partner' AND scope_id IS NOT NULL) a
           JOIN partners p ON p.id = a.scope_id AND p.status = 'active'
           JOIN companies c ON c.id = $2 AND c.partner_id = p.id
         UNION ALL
         SELECT 4, 'platform', NULL::uuid
          WHERE EXISTS (SELECT 1 FROM user_role_assignments WHERE user_id = $1 AND scope_type = 'platform')
            AND EXISTS (SELECT 1 FROM companies WHERE id = $2)
       )
       SELECT scope_type, scope_id FROM cand ORDER BY prec, scope_id LIMIT 1`,
      [userId, companyId],
    );
    const row = rows[0];
    if (!row) return null;
    return { via: { scopeType: row.scope_type, scopeId: row.scope_id } };
  });
}

/** One person who may open a company's books, through the assignment admission would pick for them. */
export interface CompanyPerson {
  userId: string;
  via: { scopeType: 'company' | 'ca_firm'; scopeId: string };
  /** A firm's staff member put on this client by name (as opposed to firm-wide reach alone). */
  assigned: boolean;
  /** The admitting scope's permission keys. */
  keys: ReadonlySet<string>;
}

/**
 * T-2601: the reverse of `resolveCompanyAdmission`: every ACTIVE user on the client side or in an engaged firm who
 * reaches `companyId`, with the same precedence and reach rule. Partner and platform people are left out: alerts are
 * for those who work on the books. Needs a PLATFORM session (background jobs only).
 */
export async function listCompanyPeople(client: PoolClient, companyId: string): Promise<CompanyPerson[]> {
  const { rows } = await client.query<{ user_id: string; scope_type: 'company' | 'ca_firm'; scope_id: string; assigned: boolean; keys: string[] }>(
    `WITH cand AS (
       SELECT a.user_id, 1 AS prec, 'company'::text AS scope_type, a.scope_id, false AS assigned
         FROM user_role_assignments a
        WHERE a.scope_type = 'company' AND a.scope_id = $1
       UNION ALL
       SELECT a.user_id, 2, 'ca_firm', f.id, s.user_id IS NOT NULL
         FROM ca_firm_clients e
         JOIN ca_firms f ON f.id = e.ca_firm_id AND f.status = 'active'
         JOIN user_role_assignments a ON a.scope_type = 'ca_firm' AND a.scope_id = f.id
         LEFT JOIN ca_firm_client_staff s ON s.engagement_id = e.id AND s.user_id = a.user_id
        WHERE e.company_id = $1 AND e.status = 'active'
          AND (s.user_id IS NOT NULL OR ${firmWideSql('f.id', 'a.user_id')})
     ),
     best AS (
       SELECT DISTINCT ON (user_id) user_id, scope_type, scope_id, assigned FROM cand ORDER BY user_id, prec, scope_id
     )
     SELECT b.user_id, b.scope_type, b.scope_id, b.assigned,
            (SELECT coalesce(array_agg(DISTINCT p.key), '{}')
               FROM user_role_assignments a
               JOIN role_permissions rp ON rp.role_id = a.role_id
               JOIN permissions p ON p.id = rp.permission_id
              WHERE a.user_id = b.user_id AND a.scope_type::text = b.scope_type AND a.scope_id = b.scope_id) AS keys
       FROM best b
       JOIN users u ON u.id = b.user_id AND u.status = 'active'`,
    [companyId],
  );
  return rows.map((r) => ({ userId: r.user_id, via: { scopeType: r.scope_type, scopeId: r.scope_id }, assigned: r.assigned, keys: new Set(r.keys) }));
}

/**
 * T-2601: of these companies and firms, the ones `userId` can still work in today, as the client side or through a firm
 * (the first two admission tiers). One set-based query, so an alert list never asks per row.
 */
export async function filterReachable(
  client: PoolClient,
  userId: string,
  ids: { companyIds: string[]; firmIds: string[] },
  restore: RestoreVars,
): Promise<{ companyIds: string[]; firmIds: string[] }> {
  if (ids.companyIds.length === 0 && ids.firmIds.length === 0) return { companyIds: [], firmIds: [] };
  return withPlatformRead(client, restore, async () => {
    const { rows } = await client.query<{ kind: 'company' | 'firm'; id: string }>(
      `WITH myfirms AS (
         SELECT DISTINCT f.id FROM user_role_assignments a
           JOIN ca_firms f ON f.id = a.scope_id AND f.status = 'active'
          WHERE a.user_id = $1 AND a.scope_type = 'ca_firm'
       )
       SELECT 'firm' AS kind, id FROM myfirms WHERE id = ANY($3::uuid[])
       UNION ALL
       SELECT 'company', c.id FROM unnest($2::uuid[]) AS c(id)
        WHERE EXISTS (SELECT 1 FROM user_role_assignments a WHERE a.user_id = $1 AND a.scope_type = 'company' AND a.scope_id = c.id)
           OR EXISTS (
             SELECT 1 FROM ca_firm_clients e JOIN myfirms f ON f.id = e.ca_firm_id
              WHERE e.company_id = c.id AND e.status = 'active'
                AND (${firmWideSql('f.id')}
                     OR EXISTS (SELECT 1 FROM ca_firm_client_staff s WHERE s.engagement_id = e.id AND s.user_id = $1)))`,
      [userId, ids.companyIds, ids.firmIds],
    );
    return { companyIds: rows.filter((r) => r.kind === 'company').map((r) => r.id), firmIds: rows.filter((r) => r.kind === 'firm').map((r) => r.id) };
  });
}

// ------------------------------------------------------------- discovery

export interface DiscoveryQuery {
  page: number;
  pageSize: number;
  search?: string | undefined;
  sortColumn: 'name' | 'created_at';
  sortDir: 'asc' | 'desc';
  /** Only rows admitted through this tier. */
  viaType?: ScopeType | undefined;
}

export interface DiscoveredCompanyRow {
  id: string;
  name: string;
  legalName: string | null;
  gstin: string | null;
  stateCode: string | null;
  status: 'active' | 'suspended' | 'closed';
  partnerId: string | null;
  via: { scopeType: ScopeType; scopeId: string | null; name: string };
}

interface DiscoveredDbRow {
  id: string;
  name: string;
  legal_name: string | null;
  gstin: string | null;
  state_code: string | null;
  status: 'active' | 'suspended' | 'closed';
  partner_id: string | null;
  via_type: ScopeType;
  via_id: string | null;
  via_name: string;
  total: string;
}

/**
 * The paginated discovery query: every company the user is admitted to, once,
 * through the winning assignment (`DISTINCT ON (company_id)` by D2 precedence),
 * keeping only rows whose winning `via` is in `allowedVia` — the service passes
 * the scopes whose roles hold `company.view` (AC 9: the key is checked against
 * the target's own `via` set, with no fall-through to a lower tier).
 */
export async function listReachableCompanies(
  client: PoolClient,
  userId: string,
  query: DiscoveryQuery,
  allowedVia: AdmissionVia[],
  restore: RestoreVars,
): Promise<{ rows: DiscoveredCompanyRow[]; total: number }> {
  if (allowedVia.length === 0) return { rows: [], total: 0 };
  return withPlatformRead(client, restore, async () => {
    const params: unknown[] = [
      userId,
      allowedVia.map((v) => v.scopeType),
      allowedVia.map((v) => v.scopeId),
    ];
    const filters: string[] = [
      `EXISTS (SELECT 1 FROM unnest($2::text[], $3::uuid[]) AS al(t, i)
                WHERE al.t = b.via_type AND al.i IS NOT DISTINCT FROM b.via_id)`,
    ];
    if (query.viaType) {
      params.push(query.viaType);
      filters.push(`b.via_type = $${params.length}`);
    }
    if (query.search) {
      params.push(`%${escapeLike(query.search)}%`);
      const p = `$${params.length}`;
      filters.push(`(c.name ILIKE ${p} OR c.legal_name ILIKE ${p} OR c.gstin ILIKE ${p})`);
    }
    params.push(query.pageSize, (query.page - 1) * query.pageSize);
    const limitP = `$${params.length - 1}`;
    const offsetP = `$${params.length}`;

    const { rows } = await client.query<DiscoveredDbRow>(
      `WITH a AS (
         SELECT DISTINCT scope_type, scope_id FROM user_role_assignments WHERE user_id = $1
       ),
       cand AS (
         SELECT 1 AS prec, 'company'::text AS via_type, c.id AS company_id, c.id AS via_id, c.name AS via_name
           FROM a JOIN companies c ON a.scope_type = 'company' AND c.id = a.scope_id
         UNION ALL
         SELECT 2, 'ca_firm', e.company_id, f.id, f.name
           FROM a
           JOIN ca_firms f ON a.scope_type = 'ca_firm' AND f.id = a.scope_id AND f.status = 'active'
           JOIN ca_firm_clients e ON e.ca_firm_id = f.id AND e.status = 'active'
          WHERE ${firmWideSql('f.id')}
             OR EXISTS (SELECT 1 FROM ca_firm_client_staff s WHERE s.engagement_id = e.id AND s.user_id = $1)
         UNION ALL
         SELECT 3, 'partner', c.id, p.id, p.name
           FROM a
           JOIN partners p ON a.scope_type = 'partner' AND p.id = a.scope_id AND p.status = 'active'
           JOIN companies c ON c.partner_id = p.id
         UNION ALL
         SELECT 4, 'platform', c.id, NULL::uuid, 'Platform'
           FROM companies c
          WHERE EXISTS (SELECT 1 FROM a WHERE scope_type = 'platform')
       ),
       best AS (
         SELECT DISTINCT ON (company_id) company_id, via_type, via_id, via_name
           FROM cand
          ORDER BY company_id, prec, via_id
       )
       SELECT c.id, c.name, c.legal_name, c.gstin, c.state_code, c.status, c.partner_id,
              b.via_type, b.via_id, b.via_name, COUNT(*) OVER ()::text AS total
         FROM best b
         JOIN companies c ON c.id = b.company_id
        WHERE ${filters.join(' AND ')}
        ORDER BY c.${query.sortColumn} ${query.sortDir}, c.id ASC
        LIMIT ${limitP} OFFSET ${offsetP}`,
      params,
    );

    return {
      rows: rows.map((r) => ({
        id: r.id,
        name: r.name,
        legalName: r.legal_name,
        gstin: r.gstin,
        stateCode: r.state_code,
        status: r.status,
        partnerId: r.partner_id,
        via: { scopeType: r.via_type, scopeId: r.via_id, name: r.via_name },
      })),
      total: rows[0] ? Number(rows[0].total) : 0,
    };
  });
}

/** Display name of an admitting scope (for `via.name`), read under the same bootstrap session. */
export async function nameOfVia(client: PoolClient, via: AdmissionVia, restore: RestoreVars): Promise<string> {
  if (via.scopeType === 'platform') return 'Platform';
  if (!via.scopeId) return '';
  const table = via.scopeType === 'company' ? 'companies' : via.scopeType === 'ca_firm' ? 'ca_firms' : 'partners';
  return withPlatformRead(client, restore, async () => {
    const { rows } = await client.query<{ name: string }>(`SELECT name FROM ${table} WHERE id = $1`, [via.scopeId]);
    return rows[0]?.name ?? '';
  });
}
