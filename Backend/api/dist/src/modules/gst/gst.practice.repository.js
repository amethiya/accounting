export async function listClients(client, s) {
    const params = [s.firmId];
    let staff = '';
    if (s.staffOnly) {
        params.push(s.userId);
        staff = `AND c.id IN (SELECT st.company_id FROM ca_firm_client_staff st WHERE st.user_id = $2::uuid AND st.ca_firm_id = $1::uuid)`;
    }
    const { rows } = await client.query(`SELECT c.id, c.name, c.gstin, c.state_code, s.return_frequency,
            (SELECT max(p.updated_at) FROM gst_return_periods p WHERE p.company_id = c.id) AS last_activity
       FROM ca_firm_clients e
       JOIN companies c ON c.id = e.company_id
       LEFT JOIN gst_company_settings s ON s.company_id = c.id
      WHERE e.ca_firm_id = $1::uuid AND e.status = 'active' ${staff}
      ORDER BY lower(c.name), c.id`, params);
    return rows.map((r) => ({
        companyId: r.id,
        name: r.name,
        gstin: r.gstin,
        stateCode: r.state_code,
        frequency: r.return_frequency ?? 'monthly',
        lastActivityAt: r.last_activity?.toISOString() ?? null,
    }));
}
export async function listPeriods(client, companyIds, periods) {
    if (companyIds.length === 0)
        return [];
    const { rows } = await client.query(`SELECT company_id, return_type, period, status, filed_on::text AS filed_on
       FROM gst_return_periods WHERE company_id = ANY($1::uuid[]) AND period = ANY($2::text[])`, [companyIds, periods]);
    return rows.map((r) => ({ companyId: r.company_id, returnType: r.return_type, period: r.period, status: r.status, filedOn: r.filed_on }));
}
//# sourceMappingURL=gst.practice.repository.js.map