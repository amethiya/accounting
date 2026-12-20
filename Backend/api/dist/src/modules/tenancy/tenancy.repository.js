export function mapCompanyRow(row) {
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
export async function holdsAssignmentInScope(client, userId, scopeType, scopeId) {
    const { rows } = await client.query(`SELECT 1
       FROM user_role_assignments
      WHERE user_id = $1 AND scope_type = $2 AND scope_id IS NOT DISTINCT FROM $3::uuid
      LIMIT 1`, [userId, scopeType, scopeId]);
    return rows.length > 0;
}
/** Whether the user holds a platform-scope assignment, or a partner-scope one (and which partner). */
export async function myAdminScope(client, userId) {
    const { rows } = await client.query(`SELECT scope_type, scope_id
       FROM user_role_assignments
      WHERE user_id = $1 AND scope_type IN ('platform', 'partner')`, [userId]);
    if (rows.some((row) => row.scope_type === 'platform')) {
        return { scopeType: 'platform' };
    }
    const partnerRow = rows.find((row) => row.scope_type === 'partner' && row.scope_id);
    return partnerRow?.scope_id ? { scopeType: 'partner', partnerId: partnerRow.scope_id } : null;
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
export async function mySingleAssignment(client, userId) {
    const { rows } = await client.query(`SELECT DISTINCT scope_type, scope_id
       FROM user_role_assignments
      WHERE user_id = $1`, [userId]);
    if (rows.length !== 1)
        return null;
    const row = rows[0];
    if (!row)
        return null;
    return { scopeType: row.scope_type, scopeId: row.scope_id };
}
export async function findCompanyById(client, companyId) {
    const { rows } = await client.query(`SELECT ${COMPANY_COLUMNS} FROM companies WHERE id = $1`, [
        companyId,
    ]);
    return rows[0] ? mapCompanyRow(rows[0]) : null;
}
export async function insertCompany(client, input) {
    const { rows } = await client.query(`INSERT INTO companies (partner_id, ca_firm_id, name, legal_name, gstin, pan, state_code, financial_year_start_month)
     VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8, 4))
     RETURNING ${COMPANY_COLUMNS}`, [
        input.partnerId,
        input.caFirmId ?? null,
        input.name,
        input.legalName ?? null,
        input.gstin ?? null,
        input.pan ?? null,
        input.stateCode ?? null,
        input.financialYearStartMonth ?? null,
    ]);
    const row = rows[0];
    if (!row)
        throw new Error('insertCompany: INSERT ... RETURNING produced no row.');
    return mapCompanyRow(row);
}
/** No DELETE route exists for companies (HANDOFF rule 10; T-0205 AC — status becomes `closed` instead). */
export async function updateCompany(client, companyId, patch) {
    const sets = [];
    const values = [];
    let i = 1;
    const assign = (column, value) => {
        sets.push(`${column} = $${i}`);
        values.push(value);
        i += 1;
    };
    if (patch.name !== undefined)
        assign('name', patch.name);
    if (patch.legalName !== undefined)
        assign('legal_name', patch.legalName);
    if (patch.gstin !== undefined)
        assign('gstin', patch.gstin);
    if (patch.pan !== undefined)
        assign('pan', patch.pan);
    if (patch.stateCode !== undefined)
        assign('state_code', patch.stateCode);
    if (patch.financialYearStartMonth !== undefined)
        assign('financial_year_start_month', patch.financialYearStartMonth);
    if (patch.caFirmId !== undefined)
        assign('ca_firm_id', patch.caFirmId);
    if (patch.status !== undefined)
        assign('status', patch.status);
    if (sets.length === 0)
        return findCompanyById(client, companyId);
    sets.push('updated_at = now()');
    values.push(companyId);
    const { rows } = await client.query(`UPDATE companies SET ${sets.join(', ')} WHERE id = $${i} RETURNING ${COMPANY_COLUMNS}`, values);
    return rows[0] ? mapCompanyRow(rows[0]) : null;
}
function mapPartnerRow(row) {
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
/**
 * `partners` carries no RLS (migration 0001 forces it only on companies,
 * company_memberships, ca_firm_clients, ca_firms, audit_log, user_sessions —
 * see that file's header comment), so narrowing "which partners can this
 * caller see" is this module's job, not the database's.
 */
export async function listPartners(client, filter) {
    const conditions = [];
    const params = [];
    const add = (sql, value) => {
        params.push(value);
        conditions.push(sql.replace('?', `$${params.length}`));
    };
    if (filter.scope !== 'all')
        add('id = ANY(?::uuid[])', filter.scope.partnerIds);
    // Ticket scope line: "a `search` filter on `name` (and `slug` for partners)" (T-0209 finding 6).
    if (filter.search) {
        params.push(`%${filter.search}%`);
        conditions.push(`(name ILIKE $${params.length} OR slug ILIKE $${params.length})`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const totalResult = await client.query(`SELECT COUNT(*)::text AS count FROM partners ${where}`, params);
    const rowsResult = await client.query(`SELECT id, name, slug, status, created_at, updated_at FROM partners ${where}
     ORDER BY ${filter.sortColumn} ${filter.sortDir}, id ASC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, filter.pageSize, (filter.page - 1) * filter.pageSize]);
    return { rows: rowsResult.rows.map(mapPartnerRow), total: Number(totalResult.rows[0]?.count ?? '0') };
}
export async function findPartnerById(client, partnerId) {
    const { rows } = await client.query(`SELECT id, name, slug, status, created_at, updated_at FROM partners WHERE id = $1`, [partnerId]);
    return rows[0] ? mapPartnerRow(rows[0]) : null;
}
/** T-2302: the id of an ACTIVE partner with this slug (host-to-brand resolution). Partners carry no RLS. */
export async function findActivePartnerIdBySlug(client, slug) {
    const { rows } = await client.query(`SELECT id FROM partners WHERE slug = $1 AND status = 'active'`, [slug]);
    return rows[0]?.id ?? null;
}
export async function insertPartner(client, input) {
    const { rows } = await client.query(`INSERT INTO partners (name, slug) VALUES ($1, $2)
     RETURNING id, name, slug, status, created_at, updated_at`, [input.name, input.slug]);
    const row = rows[0];
    if (!row)
        throw new Error('insertPartner: INSERT ... RETURNING produced no row.');
    return mapPartnerRow(row);
}
export async function updatePartner(client, partnerId, patch) {
    const sets = [];
    const values = [];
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
    if (sets.length === 0)
        return findPartnerById(client, partnerId);
    sets.push('updated_at = now()');
    values.push(partnerId);
    const { rows } = await client.query(`UPDATE partners SET ${sets.join(', ')} WHERE id = $${i}
     RETURNING id, name, slug, status, created_at, updated_at`, values);
    return rows[0] ? mapPartnerRow(rows[0]) : null;
}
function mapCaFirmRow(row) {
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
/**
 * RLS-scoped: platform sees all, a partner sees its own, a `ca_firm`-scoped
 * caller sees itself (migration 0004, T-0209), a company sees the firms
 * engaged as its client. No JS-level containment here on purpose — the
 * `ca_firms_tenant_isolation` policy on the request's own connection already
 * does the whole job; `search`/`sort`/pagination only narrow what RLS already
 * let through.
 */
export async function listCaFirms(client, filter) {
    const conditions = [];
    const params = [];
    const add = (sql, value) => {
        params.push(value);
        conditions.push(sql.replace('?', `$${params.length}`));
    };
    if (filter.search)
        add('name ILIKE ?', `%${filter.search}%`);
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const totalResult = await client.query(`SELECT COUNT(*)::text AS count FROM ca_firms ${where}`, params);
    const rowsResult = await client.query(`SELECT ${CA_FIRM_COLUMNS} FROM ca_firms ${where}
     ORDER BY ${filter.sortColumn} ${filter.sortDir}, id ASC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, filter.pageSize, (filter.page - 1) * filter.pageSize]);
    return { rows: rowsResult.rows.map(mapCaFirmRow), total: Number(totalResult.rows[0]?.count ?? '0') };
}
export async function findCaFirmById(client, id) {
    const { rows } = await client.query(`SELECT ${CA_FIRM_COLUMNS} FROM ca_firms WHERE id = $1`, [id]);
    return rows[0] ? mapCaFirmRow(rows[0]) : null;
}
export async function insertCaFirm(client, input) {
    const { rows } = await client.query(`INSERT INTO ca_firms (partner_id, name, registration_number)
     VALUES ($1, $2, $3)
     RETURNING ${CA_FIRM_COLUMNS}`, [input.partnerId, input.name, input.registrationNumber ?? null]);
    const row = rows[0];
    if (!row)
        throw new Error('insertCaFirm: INSERT ... RETURNING produced no row.');
    return mapCaFirmRow(row);
}
export async function updateCaFirm(client, id, patch) {
    const sets = [];
    const values = [];
    let i = 1;
    const assign = (column, value) => {
        sets.push(`${column} = $${i}`);
        values.push(value);
        i += 1;
    };
    if (patch.name !== undefined)
        assign('name', patch.name);
    if (patch.registrationNumber !== undefined)
        assign('registration_number', patch.registrationNumber);
    if (patch.status !== undefined)
        assign('status', patch.status);
    if (sets.length === 0)
        return findCaFirmById(client, id);
    sets.push('updated_at = now()');
    values.push(id);
    const { rows } = await client.query(`UPDATE ca_firms SET ${sets.join(', ')} WHERE id = $${i} RETURNING ${CA_FIRM_COLUMNS}`, values);
    return rows[0] ? mapCaFirmRow(rows[0]) : null;
}
/**
 * The caller's own assignments grouped by distinct scope, with the scope's
 * display name (T-0601 /me/scopes). Bound to `$1` = the caller's own user id.
 * Names come from tables under forced RLS, so the CALLER wraps this in a
 * temporary platform read (see `tenancy.service.ts`).
 */
export async function listMyScopeRows(client, userId) {
    const { rows } = await client.query(`SELECT a.scope_type, a.scope_id,
            CASE a.scope_type
              WHEN 'platform' THEN 'Platform'
              WHEN 'partner' THEN (SELECT name FROM partners WHERE id = a.scope_id)
              WHEN 'ca_firm' THEN (SELECT name FROM ca_firms WHERE id = a.scope_id)
              WHEN 'company' THEN (SELECT name FROM companies WHERE id = a.scope_id)
            END AS name,
            jsonb_agg(DISTINCT jsonb_build_object('slug', r.slug, 'name', r.name)) AS roles
       FROM user_role_assignments a
       JOIN roles r ON r.id = a.role_id
      WHERE a.user_id = $1
      GROUP BY a.scope_type, a.scope_id
      ORDER BY a.scope_type, 3, a.scope_id`, [userId]);
    return rows.map((row) => ({
        scopeType: row.scope_type,
        scopeId: row.scope_id,
        name: row.name ?? '',
        roles: row.roles,
    }));
}
/** Whether `caFirmId` has an ACTIVE engagement on `companyId` (Q-TEN-02: the managing firm must). Caller sets the session. */
export async function hasActiveEngagement(client, caFirmId, companyId) {
    const { rows } = await client.query(`SELECT 1 FROM ca_firm_clients WHERE ca_firm_id = $1 AND company_id = $2 AND status = 'active' LIMIT 1`, [caFirmId, companyId]);
    return rows.length > 0;
}
/**
 * T-0901: the company's managing firm (`companies.ca_firm_id`) when it has an ACTIVE engagement on it, else null.
 * Read-only; company-session RLS already admits both reads.
 */
export async function findManagingEngagement(client, companyId) {
    const { rows } = await client.query(`SELECT f.id AS ca_firm_id, f.name, e.id AS engagement_id
       FROM companies c
       JOIN ca_firm_clients e ON e.ca_firm_id = c.ca_firm_id AND e.company_id = c.id AND e.status = 'active'
       JOIN ca_firms f ON f.id = c.ca_firm_id
      WHERE c.id = $1
      LIMIT 1`, [companyId]);
    const row = rows[0];
    return row ? { caFirmId: row.ca_firm_id, caFirmName: row.name, engagementId: row.engagement_id } : null;
}
//# sourceMappingURL=tenancy.repository.js.map