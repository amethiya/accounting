import type { PoolClient } from 'pg';

import type { ScopeType } from '../../common/context.js';

/**
 * Plain, parameterised SQL against the per-request client (`request.pg`,
 * decorated by `plugins/tenancy.plugin.ts`) rather than the drizzle query
 * builder. Every query in this file runs behind forced row-level security
 * (HANDOFF §5.4, §9.8) and several of them deliberately change the RLS
 * session variables mid-request (see `tenancy.session.ts`); writing that out
 * as explicit SQL keeps exactly what each query is allowed to see visible at
 * the call site, which matters more here than the usual ORM convenience.
 */

export interface CompanyRow {
  id: string;
  partnerId: string | null;
  caFirmId: string | null;
  name: string;
  legalName: string | null;
  gstin: string | null;
  pan: string | null;
  stateCode: string | null;
  financialYearStartMonth: number;
  status: 'active' | 'suspended' | 'closed';
  /** T-0704 profile columns (all nullable except currency). */
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  pincode: string | null;
  phone: string | null;
  email: string | null;
  currency: 'INR';
  entityType: CompanyEntityTypeValue | null;
  /** Logo metadata. The storage key is deliberately NOT here: see `findCompanyLogoKey`. */
  logoContentType: string | null;
  logoSha256: string | null;
  logoUpdatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CompanyEntityTypeValue = 'proprietorship' | 'partnership' | 'llp' | 'private_limited' | 'public_limited';

export interface CompanyDbRow {
  id: string;
  partner_id: string | null;
  ca_firm_id: string | null;
  name: string;
  legal_name: string | null;
  gstin: string | null;
  pan: string | null;
  state_code: string | null;
  financial_year_start_month: number;
  status: 'active' | 'suspended' | 'closed';
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  pincode: string | null;
  phone: string | null;
  email: string | null;
  currency: string;
  entity_type: CompanyEntityTypeValue | null;
  logo_content_type: string | null;
  logo_sha256: string | null;
  logo_updated_at: string | null;
  created_at: string;
  updated_at: string;
}

export function mapCompanyRow(row: CompanyDbRow): CompanyRow {
  return {
    id: row.id,
    partnerId: row.partner_id,
    caFirmId: row.ca_firm_id,
    name: row.name,
    legalName: row.legal_name,
    gstin: row.gstin,
    pan: row.pan,
    stateCode: row.state_code,
    financialYearStartMonth: row.financial_year_start_month,
    status: row.status,
    addressLine1: row.address_line1,
    addressLine2: row.address_line2,
    city: row.city,
    pincode: row.pincode,
    phone: row.phone,
    email: row.email,
    currency: 'INR',
    entityType: row.entity_type,
    logoContentType: row.logo_content_type,
    logoSha256: row.logo_sha256,
    logoUpdatedAt: row.logo_updated_at === null ? null : new Date(row.logo_updated_at).toISOString(),
    // node-pg parses `timestamptz` columns into JS `Date` objects at
    // runtime regardless of this interface's `string` type (that typing was
    // aspirational — nothing exercised this mapper end-to-end until B6 wired
    // routes onto it). `tenancy.schema.ts`'s `companyResponse` requires a
    // string, and `new Date(x).toISOString()` is a no-op when `x` already
    // is a string, so this is correct either way.
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export const COMPANY_COLUMNS = `id, partner_id, ca_firm_id, name, legal_name, gstin, pan, state_code,
  financial_year_start_month, status, address_line1, address_line2, city, pincode, phone, email, currency,
  entity_type, logo_content_type, logo_sha256, logo_updated_at, created_at, updated_at`;

/**
 * Whether the user holds at least one role assignment at EXACTLY this scope
 * (`X-Scope`, T-0601 D6). `user_role_assignments` carries no RLS (migration
 * 0001 only forces it on the tenancy tables themselves), so this is a plain,
 * unconditional read and safe as a bootstrap check before any session
 * variable is set. Company admission is not here: see `tenancy.admission.ts`.
 */
export async function holdsAssignmentInScope(
  client: PoolClient,
  userId: string,
  scopeType: ScopeType,
  scopeId: string | null,
): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT 1
       FROM user_role_assignments
      WHERE user_id = $1 AND scope_type = $2 AND scope_id IS NOT DISTINCT FROM $3::uuid
      LIMIT 1`,
    [userId, scopeType, scopeId],
  );
  return rows.length > 0;
}

/** Whether the user holds a platform-scope assignment, or a partner-scope one (and which partner). */
export async function myAdminScope(
  client: PoolClient,
  userId: string,
): Promise<{ scopeType: 'platform' } | { scopeType: 'partner'; partnerId: string } | null> {
  const { rows } = await client.query<{ scope_type: string; scope_id: string | null }>(
    `SELECT scope_type, scope_id
       FROM user_role_assignments
      WHERE user_id = $1 AND scope_type IN ('platform', 'partner')`,
    [userId],
  );
  if (rows.some((row) => row.scope_type === 'platform')) {
    return { scopeType: 'platform' };
  }
  const partnerRow = rows.find((row) => row.scope_type === 'partner' && row.scope_id);
  return partnerRow?.scope_id ? { scopeType: 'partner', partnerId: partnerRow.scope_id } : null;
}

export interface OwnScopeAssignment {
  scopeType: ScopeType;
  scopeId: string | null;
}

/**
 * The caller's own scope, when unambiguous — B7 fix. `tenancy.plugin.ts` used
 * to hard-code `scopeType: 'company'` for every request without an
 * `X-Company-Id` header, which 403'd every partner- and ca_firm-scoped role
 * on every route (there is no header equivalent of `X-Company-Id` for those
 * scopes to select with). This mirrors the exact rule
 * `auth.service.ts`'s `resolveDefaultScope` already applies at login: a user
 * holding exactly one distinct scope across their role assignments has an
 * unambiguous scope to act in; zero or more than one stays unresolved and
 * requires an explicit selection (today, only company selection has one:
 * `X-Company-Id`). Reads `user_role_assignments`, which carries no RLS (see
 * `isCompanyAssigned`'s comment above), so this is safe to call before any
 * session variable has been set for the request.
 */
export async function mySingleAssignment(client: PoolClient, userId: string): Promise<OwnScopeAssignment | null> {
  const { rows } = await client.query<{ scope_type: ScopeType; scope_id: string | null }>(
    `SELECT DISTINCT scope_type, scope_id
       FROM user_role_assignments
      WHERE user_id = $1`,
    [userId],
  );
  if (rows.length !== 1) return null;
  const row = rows[0];
  if (!row) return null;
  return { scopeType: row.scope_type, scopeId: row.scope_id };
}

export async function findCompanyById(client: PoolClient, companyId: string): Promise<CompanyRow | null> {
  const { rows } = await client.query<CompanyDbRow>(`SELECT ${COMPANY_COLUMNS} FROM companies WHERE id = $1`, [
    companyId,
  ]);
  return rows[0] ? mapCompanyRow(rows[0]) : null;
}

export interface CreateCompanyInput {
  name: string;
  legalName?: string | null;
  gstin?: string | null;
  pan?: string | null;
  stateCode?: string | null;
  financialYearStartMonth?: number;
  caFirmId?: string | null;
  partnerId: string | null;
}

export async function insertCompany(client: PoolClient, input: CreateCompanyInput): Promise<CompanyRow> {
  const { rows } = await client.query<CompanyDbRow>(
    `INSERT INTO companies (partner_id, ca_firm_id, name, legal_name, gstin, pan, state_code, financial_year_start_month)
     VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8, 4))
     RETURNING ${COMPANY_COLUMNS}`,
    [
      input.partnerId,
      input.caFirmId ?? null,
      input.name,
      input.legalName ?? null,
      input.gstin ?? null,
      input.pan ?? null,
      input.stateCode ?? null,
      input.financialYearStartMonth ?? null,
    ],
  );
  const row = rows[0];
  if (!row) throw new Error('insertCompany: INSERT ... RETURNING produced no row.');
  return mapCompanyRow(row);
}

export interface UpdateCompanyInput {
  name?: string;
  legalName?: string | null;
  gstin?: string | null;
  pan?: string | null;
  stateCode?: string | null;
  financialYearStartMonth?: number;
  caFirmId?: string | null;
  status?: 'active' | 'suspended' | 'closed';
}

/** No DELETE route exists for companies (HANDOFF rule 10; T-0205 AC — status becomes `closed` instead). */
export async function updateCompany(
  client: PoolClient,
  companyId: string,
  patch: UpdateCompanyInput,
): Promise<CompanyRow | null> {
  const sets: string[] = [];
  const values: unknown[] = [];
  let i = 1;
  const assign = (column: string, value: unknown) => {
    sets.push(`${column} = $${i}`);
    values.push(value);
    i += 1;
  };
  if (patch.name !== undefined) assign('name', patch.name);
  if (patch.legalName !== undefined) assign('legal_name', patch.legalName);
  if (patch.gstin !== undefined) assign('gstin', patch.gstin);
  if (patch.pan !== undefined) assign('pan', patch.pan);
  if (patch.stateCode !== undefined) assign('state_code', patch.stateCode);
  if (patch.financialYearStartMonth !== undefined) assign('financial_year_start_month', patch.financialYearStartMonth);
  if (patch.caFirmId !== undefined) assign('ca_firm_id', patch.caFirmId);
  if (patch.status !== undefined) assign('status', patch.status);
  if (sets.length === 0) return findCompanyById(client, companyId);
  sets.push('updated_at = now()');
  values.push(companyId);
  const { rows } = await client.query<CompanyDbRow>(
    `UPDATE companies SET ${sets.join(', ')} WHERE id = $${i} RETURNING ${COMPANY_COLUMNS}`,
    values,
  );
  return rows[0] ? mapCompanyRow(rows[0]) : null;
}

// ---------------------------------------------------------------- partners

export interface PartnerRow {
  id: string;
  name: string;
  slug: string;
  status: 'active' | 'suspended' | 'closed';
  createdAt: string;
  updatedAt: string;
}

interface PartnerDbRow {
  id: string;
  name: string;
  slug: string;
  status: 'active' | 'suspended' | 'closed';
  created_at: string;
  updated_at: string;
}

function mapPartnerRow(row: PartnerDbRow): PartnerRow {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    status: row.status,
    // node-pg parses `timestamptz` into a JS `Date` at runtime regardless of
    // this interface's `string` type — same latent gap `mapCompanyRow`
    // already guards against (tenancy.repository.ts, T-0205's comment on
    // that mapper), just never exercised for partners until T-0209 routed
    // `GET /partners` for the first time and `fastify-type-provider-zod`'s
    // response serializer caught the mismatch immediately.
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export interface ListPartnersFilter {
  /**
   * `'all'` for a platform-scope caller; the exact set of partner ids the
   * caller actually reaches otherwise (T-0209 finding 2 —
   * `rbacService.callerReachablePartnerIds`, not the caller's merely
   * *acting* scope). `tenancy.service.ts` returns an empty page without
   * calling this at all when that set is empty.
   */
  scope: 'all' | { partnerIds: string[] };
  page: number;
  pageSize: number;
  search?: string;
  /** Already validated against a whitelist by tenancy.service.ts — never raw user input. */
  sortColumn: 'name' | 'slug' | 'status' | 'created_at';
  sortDir: 'asc' | 'desc';
}

/**
 * `partners` carries no RLS (migration 0001 forces it only on companies,
 * company_memberships, ca_firm_clients, ca_firms, audit_log, user_sessions —
 * see that file's header comment), so narrowing "which partners can this
 * caller see" is this module's job, not the database's.
 */
export async function listPartners(
  client: PoolClient,
  filter: ListPartnersFilter,
): Promise<{ rows: PartnerRow[]; total: number }> {
  const conditions: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, value: unknown): void => {
    params.push(value);
    conditions.push(sql.replace('?', `$${params.length}`));
  };
  if (filter.scope !== 'all') add('id = ANY(?::uuid[])', filter.scope.partnerIds);
  // Ticket scope line: "a `search` filter on `name` (and `slug` for partners)" (T-0209 finding 6).
  if (filter.search) {
    params.push(`%${filter.search}%`);
    conditions.push(`(name ILIKE $${params.length} OR slug ILIKE $${params.length})`);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const totalResult = await client.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM partners ${where}`, params);

  const rowsResult = await client.query<PartnerDbRow>(
    `SELECT id, name, slug, status, created_at, updated_at FROM partners ${where}
     ORDER BY ${filter.sortColumn} ${filter.sortDir}, id ASC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, filter.pageSize, (filter.page - 1) * filter.pageSize],
  );

  return { rows: rowsResult.rows.map(mapPartnerRow), total: Number(totalResult.rows[0]?.count ?? '0') };
}

export async function findPartnerById(client: PoolClient, partnerId: string): Promise<PartnerRow | null> {
  const { rows } = await client.query<PartnerDbRow>(
    `SELECT id, name, slug, status, created_at, updated_at FROM partners WHERE id = $1`,
    [partnerId],
  );
  return rows[0] ? mapPartnerRow(rows[0]) : null;
}

/** T-2302: the id of an ACTIVE partner with this slug (host-to-brand resolution). Partners carry no RLS. */
export async function findActivePartnerIdBySlug(client: PoolClient, slug: string): Promise<string | null> {
  const { rows } = await client.query<{ id: string }>(`SELECT id FROM partners WHERE slug = $1 AND status = 'active'`, [slug]);
  return rows[0]?.id ?? null;
}

/** T-5601. Partners carry no RLS: the caller decides who may ask. */
export async function findPartnerSlug(client: PoolClient, partnerId: string): Promise<string | null> {
  const { rows } = await client.query<{ slug: string }>('SELECT slug FROM partners WHERE id = $1', [partnerId]);
  return rows[0]?.slug ?? null;
}

export async function partnerSlugExists(client: PoolClient, slug: string): Promise<boolean> {
  const { rows } = await client.query('SELECT 1 FROM partners WHERE slug = $1', [slug]);
  return rows.length > 0;
}

/** Null when the slug is already used (the unique index decides, so a race cannot slip through). */
export async function insertPartner(client: PoolClient, input: { name: string; slug: string }): Promise<PartnerRow | null> {
  const { rows } = await client.query<PartnerDbRow>(
    `INSERT INTO partners (name, slug) VALUES ($1, $2)
     ON CONFLICT (slug) DO NOTHING
     RETURNING id, name, slug, status, created_at, updated_at`,
    [input.name, input.slug],
  );
  const row = rows[0];
  return row ? mapPartnerRow(row) : null;
}

export async function updatePartner(
  client: PoolClient,
  partnerId: string,
  patch: { name?: string; status?: 'active' | 'suspended' | 'closed' },
): Promise<PartnerRow | null> {
  const sets: string[] = [];
  const values: unknown[] = [];
  let i = 1;
  if (patch.name !== undefined) {
    sets.push(`name = $${i}`);
    values.push(patch.name);
    i += 1;
  }
  if (patch.status !== undefined) {
    sets.push(`status = $${i}`);
    values.push(patch.status);
    i += 1;
  }
  if (sets.length === 0) return findPartnerById(client, partnerId);
  sets.push('updated_at = now()');
  values.push(partnerId);
  const { rows } = await client.query<PartnerDbRow>(
    `UPDATE partners SET ${sets.join(', ')} WHERE id = $${i}
     RETURNING id, name, slug, status, created_at, updated_at`,
    values,
  );
  return rows[0] ? mapPartnerRow(rows[0]) : null;
}

// ---------------------------------------------------------------- ca_firms

export interface CaFirmRow {
  id: string;
  partnerId: string | null;
  name: string;
  registrationNumber: string | null;
  status: 'active' | 'suspended' | 'closed';
  createdAt: string;
  updatedAt: string;
}

interface CaFirmDbRow {
  id: string;
  partner_id: string | null;
  name: string;
  registration_number: string | null;
  status: 'active' | 'suspended' | 'closed';
  created_at: string;
  updated_at: string;
}

function mapCaFirmRow(row: CaFirmDbRow): CaFirmRow {
  return {
    id: row.id,
    partnerId: row.partner_id,
    name: row.name,
    registrationNumber: row.registration_number,
    status: row.status,
    // Same `Date`-vs-`string` gap as `mapPartnerRow` above — see its comment.
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

const CA_FIRM_COLUMNS = `id, partner_id, name, registration_number, status, created_at, updated_at`;

export interface ListCaFirmsFilter {
  page: number;
  pageSize: number;
  search?: string;
  /** Already validated against a whitelist by tenancy.service.ts — never raw user input. */
  sortColumn: 'name' | 'status' | 'created_at';
  sortDir: 'asc' | 'desc';
}

/**
 * RLS-scoped: platform sees all, a partner sees its own, a `ca_firm`-scoped
 * caller sees itself (migration 0004, T-0209), a company sees the firms
 * engaged as its client. No JS-level containment here on purpose — the
 * `ca_firms_tenant_isolation` policy on the request's own connection already
 * does the whole job; `search`/`sort`/pagination only narrow what RLS already
 * let through.
 */
export async function listCaFirms(client: PoolClient, filter: ListCaFirmsFilter): Promise<{ rows: CaFirmRow[]; total: number }> {
  const conditions: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, value: unknown): void => {
    params.push(value);
    conditions.push(sql.replace('?', `$${params.length}`));
  };
  if (filter.search) add('name ILIKE ?', `%${filter.search}%`);
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const totalResult = await client.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM ca_firms ${where}`, params);

  const rowsResult = await client.query<CaFirmDbRow>(
    `SELECT ${CA_FIRM_COLUMNS} FROM ca_firms ${where}
     ORDER BY ${filter.sortColumn} ${filter.sortDir}, id ASC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, filter.pageSize, (filter.page - 1) * filter.pageSize],
  );

  return { rows: rowsResult.rows.map(mapCaFirmRow), total: Number(totalResult.rows[0]?.count ?? '0') };
}

export async function findCaFirmById(client: PoolClient, id: string): Promise<CaFirmRow | null> {
  const { rows } = await client.query<CaFirmDbRow>(`SELECT ${CA_FIRM_COLUMNS} FROM ca_firms WHERE id = $1`, [id]);
  return rows[0] ? mapCaFirmRow(rows[0]) : null;
}

export async function insertCaFirm(
  client: PoolClient,
  input: { name: string; registrationNumber?: string | null; partnerId: string | null },
): Promise<CaFirmRow> {
  const { rows } = await client.query<CaFirmDbRow>(
    `INSERT INTO ca_firms (partner_id, name, registration_number)
     VALUES ($1, $2, $3)
     RETURNING ${CA_FIRM_COLUMNS}`,
    [input.partnerId, input.name, input.registrationNumber ?? null],
  );
  const row = rows[0];
  if (!row) throw new Error('insertCaFirm: INSERT ... RETURNING produced no row.');
  return mapCaFirmRow(row);
}

export async function updateCaFirm(
  client: PoolClient,
  id: string,
  patch: { name?: string; registrationNumber?: string | null; status?: 'active' | 'suspended' | 'closed' },
): Promise<CaFirmRow | null> {
  const sets: string[] = [];
  const values: unknown[] = [];
  let i = 1;
  const assign = (column: string, value: unknown) => {
    sets.push(`${column} = $${i}`);
    values.push(value);
    i += 1;
  };
  if (patch.name !== undefined) assign('name', patch.name);
  if (patch.registrationNumber !== undefined) assign('registration_number', patch.registrationNumber);
  if (patch.status !== undefined) assign('status', patch.status);
  if (sets.length === 0) return findCaFirmById(client, id);
  sets.push('updated_at = now()');
  values.push(id);
  const { rows } = await client.query<CaFirmDbRow>(
    `UPDATE ca_firms SET ${sets.join(', ')} WHERE id = $${i} RETURNING ${CA_FIRM_COLUMNS}`,
    values,
  );
  return rows[0] ? mapCaFirmRow(rows[0]) : null;
}

// ----------------------------------------------------------------- /me/scopes

export interface MyScopeRow {
  scopeType: ScopeType;
  scopeId: string | null;
  name: string;
  roles: { slug: string; name: string }[];
  stopped: boolean;
}

/**
 * The caller's own assignments grouped by distinct scope, with the scope's
 * display name (T-0601 /me/scopes). Bound to `$1` = the caller's own user id.
 * Names come from tables under forced RLS, so the CALLER wraps this in a
 * temporary platform read (see `tenancy.service.ts`).
 */
export async function listMyScopeRows(client: PoolClient, userId: string): Promise<MyScopeRow[]> {
  const { rows } = await client.query<{
    scope_type: ScopeType;
    scope_id: string | null;
    name: string | null;
    stopped: boolean;
    roles: { slug: string; name: string }[];
  }>(
    `SELECT a.scope_type, a.scope_id,
            CASE a.scope_type
              WHEN 'platform' THEN 'Platform'
              WHEN 'partner' THEN (SELECT name FROM partners WHERE id = a.scope_id)
              WHEN 'ca_firm' THEN (SELECT name FROM ca_firms WHERE id = a.scope_id)
              WHEN 'company' THEN (SELECT name FROM companies WHERE id = a.scope_id)
            END AS name,
            (a.scope_type = 'ca_firm' AND EXISTS (SELECT 1 FROM ca_firms WHERE id = a.scope_id AND status <> 'active')) AS stopped,
            jsonb_agg(DISTINCT jsonb_build_object('slug', r.slug, 'name', r.name)) AS roles
       FROM user_role_assignments a
       JOIN roles r ON r.id = a.role_id
      WHERE a.user_id = $1
      GROUP BY a.scope_type, a.scope_id
      ORDER BY a.scope_type, 3, a.scope_id`,
    [userId],
  );
  return rows.map((row) => ({
    scopeType: row.scope_type,
    scopeId: row.scope_id,
    name: row.name ?? '',
    roles: row.roles,
    stopped: row.stopped,
  }));
}

/** Whether `caFirmId` has an ACTIVE engagement on `companyId` (Q-TEN-02: the managing firm must). Caller sets the session. */
export async function hasActiveEngagement(client: PoolClient, caFirmId: string, companyId: string): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT 1 FROM ca_firm_clients WHERE ca_firm_id = $1 AND company_id = $2 AND status = 'active' LIMIT 1`,
    [caFirmId, companyId],
  );
  return rows.length > 0;
}

export interface ManagingEngagementRow {
  caFirmId: string;
  caFirmName: string;
  engagementId: string;
}

/**
 * T-0901: the company's managing firm (`companies.ca_firm_id`) when it has an ACTIVE engagement on it, else null.
 * Read-only; company-session RLS already admits both reads.
 */
export async function findManagingEngagement(client: PoolClient, companyId: string): Promise<ManagingEngagementRow | null> {
  const { rows } = await client.query<{ ca_firm_id: string; name: string; engagement_id: string }>(
    `SELECT f.id AS ca_firm_id, f.name, e.id AS engagement_id
       FROM companies c
       JOIN ca_firm_clients e ON e.ca_firm_id = c.ca_firm_id AND e.company_id = c.id AND e.status = 'active'
       JOIN ca_firms f ON f.id = c.ca_firm_id
      WHERE c.id = $1
      LIMIT 1`,
    [companyId],
  );
  const row = rows[0];
  return row ? { caFirmId: row.ca_firm_id, caFirmName: row.name, engagementId: row.engagement_id } : null;
}

/** T-2601: every active company's id. */
export async function listActiveCompanyIds(client: PoolClient): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(`SELECT id FROM companies WHERE status = 'active' ORDER BY id`);
  return rows.map((r) => r.id);
}

/** M44: name and GSTIN of a firm's current clients, for duplicate checks. The caller sets a session that sees them. */
export async function listFirmClientKeys(client: PoolClient, caFirmId: string): Promise<{ name: string; gstin: string | null }[]> {
  const { rows } = await client.query<{ name: string; gstin: string | null }>(
    `SELECT c.name, c.gstin FROM ca_firm_clients e JOIN companies c ON c.id = e.company_id
      WHERE e.ca_firm_id = $1 AND e.status = 'active'`,
    [caFirmId],
  );
  return rows;
}

export interface PartnerTree {
  partnerId: string;
  firmCount: number;
  activeClientCount: number;
  closedClientCount: number;
}

/** M44: how many firms and client companies sit under each partner. RLS: platform sees all, a partner its own. */
export async function countPartnerTrees(client: PoolClient, partnerIds: string[]): Promise<PartnerTree[]> {
  const { rows } = await client.query<{ id: string; firms: string; active: string; closed: string }>(
    `SELECT p.id,
            (SELECT count(*) FROM ca_firms f WHERE f.partner_id = p.id) AS firms,
            (SELECT count(*) FROM companies c WHERE c.partner_id = p.id AND c.status = 'active') AS active,
            (SELECT count(*) FROM companies c WHERE c.partner_id = p.id AND c.status = 'closed') AS closed
       FROM partners p WHERE p.id = ANY($1::uuid[])`,
    [partnerIds],
  );
  return rows.map((r) => ({ partnerId: r.id, firmCount: Number(r.firms), activeClientCount: Number(r.active), closedClientCount: Number(r.closed) }));
}

/** M44: a partner's firms with their active client counts. */
export async function listPartnerFirms(client: PoolClient, partnerId: string): Promise<(CaFirmRow & { activeClientCount: number })[]> {
  const { rows } = await client.query<CaFirmDbRow & { active_clients: string }>(
    `SELECT f.id, f.partner_id, f.name, f.registration_number, f.status, f.created_at, f.updated_at,
            (SELECT count(*) FROM ca_firm_clients e JOIN companies c ON c.id = e.company_id
              WHERE e.ca_firm_id = f.id AND e.status = 'active' AND c.status = 'active') AS active_clients
       FROM ca_firms f WHERE f.partner_id = $1 ORDER BY f.name, f.id`,
    [partnerId],
  );
  return rows.map((row) => ({ ...mapCaFirmRow(row), activeClientCount: Number(row.active_clients) }));
}
