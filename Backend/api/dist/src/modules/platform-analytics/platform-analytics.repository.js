/**
 * T-2704 D1/D6: COUNT-only aggregate reads for the platform analytics. It reads other modules' tables (partners,
 * ca_firms, companies, users, user_role_assignments, audit_log) by architect-approved deviation (see DECISIONS.md);
 * no books table is touched and nothing but counts leaves here. `partnerId` null = whole platform. No business logic.
 */
const TZ = 'Asia/Kolkata';
/** (partner_id, user_id) for every user holding an assignment anywhere in a partner's tree. */
const TREE_USERS = `tree_users AS (
  SELECT a.scope_id AS partner_id, a.user_id FROM user_role_assignments a WHERE a.scope_type = 'partner'
  UNION SELECT f.partner_id, a.user_id FROM user_role_assignments a JOIN ca_firms f ON f.id = a.scope_id WHERE a.scope_type = 'ca_firm' AND f.partner_id IS NOT NULL
  UNION SELECT c.partner_id, a.user_id FROM user_role_assignments a JOIN companies c ON c.id = a.scope_id WHERE a.scope_type = 'company' AND c.partner_id IS NOT NULL
)`;
const num = (v) => Number(v ?? 0);
export async function partnerCounts(client) {
    const { rows } = await client.query(`SELECT count(*) AS total, count(*) FILTER (WHERE status = 'active') AS active FROM partners`);
    return { total: num(rows[0]?.total), active: num(rows[0]?.active) };
}
export async function caFirmCounts(client, partnerId) {
    const { rows } = await client.query(`SELECT count(*) AS total, count(*) FILTER (WHERE status = 'active') AS active FROM ca_firms WHERE ($1::uuid IS NULL OR partner_id = $1::uuid)`, [partnerId]);
    return { total: num(rows[0]?.total), active: num(rows[0]?.active) };
}
export async function companyCounts(client, partnerId) {
    const { rows } = await client.query(`SELECT count(*) AS total,
            count(*) FILTER (WHERE c.status = 'active') AS active,
            count(*) FILTER (WHERE c.status = 'suspended') AS suspended,
            count(*) FILTER (WHERE c.status = 'closed') AS closed,
            count(*) FILTER (WHERE c.ca_firm_id IS NOT NULL
                               OR EXISTS (SELECT 1 FROM ca_firm_clients e WHERE e.company_id = c.id AND e.status = 'active')) AS with_firm
       FROM companies c WHERE ($1::uuid IS NULL OR c.partner_id = $1::uuid)`, [partnerId]);
    const r = rows[0] ?? {};
    return { total: num(r.total), active: num(r.active), suspended: num(r.suspended), closed: num(r.closed), withFirm: num(r.with_firm) };
}
export async function userCounts(client, partnerId) {
    const { rows } = await client.query(`WITH ${TREE_USERS}
     SELECT count(*) AS total,
            count(*) FILTER (WHERE u.status = 'active') AS active,
            count(*) FILTER (WHERE u.status = 'invited') AS invited,
            count(*) FILTER (WHERE u.status IN ('suspended', 'disabled')) AS inactive,
            count(*) FILTER (WHERE u.last_login_at >= now() - interval '30 days') AS signed_in
       FROM users u
      WHERE $1::uuid IS NULL OR u.id IN (SELECT user_id FROM tree_users WHERE partner_id = $1::uuid)`, [partnerId]);
    const r = rows[0] ?? {};
    return { total: num(r.total), active: num(r.active), invited: num(r.invited), suspendedOrDisabled: num(r.inactive), signedInLast30d: num(r.signed_in) };
}
export async function topPartners(client, limit) {
    const { rows } = await client.query(`WITH ${TREE_USERS}
     SELECT p.id, p.name,
            (SELECT count(*) FROM companies c WHERE c.partner_id = p.id) AS companies,
            (SELECT count(*) FROM ca_firms f WHERE f.partner_id = p.id) AS ca_firms,
            (SELECT count(*) FROM tree_users t WHERE t.partner_id = p.id) AS users
       FROM partners p ORDER BY companies DESC, p.name ASC LIMIT $1`, [limit]);
    return rows.map((r) => ({ id: String(r.id), name: String(r.name), companies: num(r.companies), caFirms: num(r.ca_firms), users: num(r.users) }));
}
/** Bucket labels, oldest first, ending with the current day/month in Asia/Kolkata. */
export async function buckets(client, granularity, count) {
    const step = granularity === 'day' ? '1 day' : '1 month';
    const fmt = granularity === 'day' ? 'YYYY-MM-DD' : 'YYYY-MM';
    const { rows } = await client.query(`SELECT to_char(g, $4::text) AS label, (g AT TIME ZONE '${TZ}') AS start_ts
       FROM generate_series(
              date_trunc($1::text, now() AT TIME ZONE '${TZ}') - (($2::int - 1) * $3::interval),
              date_trunc($1::text, now() AT TIME ZONE '${TZ}'),
              $3::interval) AS g
      ORDER BY g`, [granularity, count, step, fmt]);
    return { labels: rows.map((r) => r.label), start: rows[0]?.start_ts ?? new Date() };
}
const SERIES = {
    newCompanies: { from: 'companies', col: 'created_at', where: '($3::uuid IS NULL OR partner_id = $3::uuid)', agg: 'count(*)' },
    newCaFirms: { from: 'ca_firms', col: 'created_at', where: '($3::uuid IS NULL OR partner_id = $3::uuid)', agg: 'count(*)' },
    newUsers: {
        from: 'users',
        col: 'created_at',
        where: '($3::uuid IS NULL OR id IN (SELECT user_id FROM tree_users WHERE partner_id = $3::uuid))',
        agg: 'count(*)',
    },
    signIns: { from: 'audit_log', col: 'occurred_at', where: "action = 'auth.login' AND $3::uuid IS NULL", agg: 'count(*)' },
    activeUsers: { from: 'audit_log', col: 'occurred_at', where: 'actor_user_id IS NOT NULL AND $3::uuid IS NULL', agg: 'count(DISTINCT actor_user_id)' },
    events: { from: 'audit_log', col: 'occurred_at', where: '$3::uuid IS NULL', agg: 'count(*)' },
};
/** Sparse `label -> count` for one series; the service zero-fills. */
export async function series(client, kind, granularity, start, partnerId) {
    const s = SERIES[kind];
    const fmt = granularity === 'day' ? 'YYYY-MM-DD' : 'YYYY-MM';
    const { rows } = await client.query(`WITH ${TREE_USERS}
     SELECT to_char(date_trunc('${granularity}', ${s.col} AT TIME ZONE '${TZ}'), '${fmt}') AS label, ${s.agg} AS n
       FROM ${s.from}
      WHERE ${s.col} >= $1::timestamptz AND ${s.where} AND $2::text = $2::text
      GROUP BY 1`, [start, granularity, partnerId]);
    return new Map(rows.map((r) => [r.label, num(r.n)]));
}
//# sourceMappingURL=platform-analytics.repository.js.map