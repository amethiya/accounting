import { setSessionVars } from './tenancy.session.js';
import { escapeLike } from '../../lib/sql.js';
async function withPlatformRead(client, restore, fn) {
    await setSessionVars(client, { userId: restore.userId, scopeType: 'platform', companyId: null, partnerId: null, caFirmId: null });
    try {
        return await fn();
    }
    finally {
        await setSessionVars(client, restore);
    }
}
/**
 * SQL fragment: user `$1` has firm-wide reach on the firm whose id is the
 * column expression `firmIdExpr` (exact ca_firm scope, `company.create`).
 */
function firmWideSql(firmIdExpr) {
    return `EXISTS (
    SELECT 1
      FROM user_role_assignments fw
      JOIN role_permissions fwrp ON fwrp.role_id = fw.role_id
      JOIN permissions fwp ON fwp.id = fwrp.permission_id
     WHERE fw.user_id = $1 AND fw.scope_type = 'ca_firm' AND fw.scope_id = ${firmIdExpr}
       AND fwp.key = 'company.create'
  )`;
}
/**
 * T-1101: firm-wide reach for user `userId` on firm `firmId`, read straight from Postgres (not the Redis
 * permission cache) with the SAME predicate admission uses, so the reach rule stays in this one file.
 */
export async function hasFirmWideReach(client, userId, firmId) {
    const { rows } = await client.query(`SELECT ${firmWideSql('$2::uuid')} AS wide`, [userId, firmId]);
    return rows[0]?.wide === true;
}
export async function resolveCompanyAdmission(client, userId, companyId, restore) {
    return withPlatformRead(client, restore, async () => {
        const { rows } = await client.query(`WITH cand AS (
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
       SELECT scope_type, scope_id FROM cand ORDER BY prec, scope_id LIMIT 1`, [userId, companyId]);
        const row = rows[0];
        if (!row)
            return null;
        return { via: { scopeType: row.scope_type, scopeId: row.scope_id } };
    });
}
/**
 * The paginated discovery query: every company the user is admitted to, once,
 * through the winning assignment (`DISTINCT ON (company_id)` by D2 precedence),
 * keeping only rows whose winning `via` is in `allowedVia` — the service passes
 * the scopes whose roles hold `company.view` (AC 9: the key is checked against
 * the target's own `via` set, with no fall-through to a lower tier).
 */
export async function listReachableCompanies(client, userId, query, allowedVia, restore) {
    if (allowedVia.length === 0)
        return { rows: [], total: 0 };
    return withPlatformRead(client, restore, async () => {
        const params = [
            userId,
            allowedVia.map((v) => v.scopeType),
            allowedVia.map((v) => v.scopeId),
        ];
        const filters = [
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
        const { rows } = await client.query(`WITH a AS (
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
        LIMIT ${limitP} OFFSET ${offsetP}`, params);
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
export async function nameOfVia(client, via, restore) {
    if (via.scopeType === 'platform')
        return 'Platform';
    if (!via.scopeId)
        return '';
    const table = via.scopeType === 'company' ? 'companies' : via.scopeType === 'ca_firm' ? 'ca_firms' : 'partners';
    return withPlatformRead(client, restore, async () => {
        const { rows } = await client.query(`SELECT name FROM ${table} WHERE id = $1`, [via.scopeId]);
        return rows[0]?.name ?? '';
    });
}
//# sourceMappingURL=tenancy.admission.js.map