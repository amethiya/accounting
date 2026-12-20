const TARGET = {
    company: { table: 'company_memberships', scopeColumn: 'company_id' },
    ca_firm: { table: 'ca_firm_memberships', scopeColumn: 'ca_firm_id' },
};
const COLUMNS = 'user_id, status, deactivated_at, deactivated_by, previous_role_ids, created_at';
function toRow(row) {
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
export async function listMemberships(client, kind, scopeId, userId) {
    const { table, scopeColumn } = TARGET[kind];
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM ${table} WHERE ${scopeColumn} = $1 AND ($2::uuid IS NULL OR user_id = $2::uuid)`, [scopeId, userId ?? null]);
    return rows.map(toRow);
}
/** The row, locked FOR UPDATE: a concurrent deactivate / reactivate of one person serialises here. */
export async function lockMembership(client, kind, scopeId, userId) {
    const { table, scopeColumn } = TARGET[kind];
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM ${table} WHERE ${scopeColumn} = $1 AND user_id = $2 FOR UPDATE`, [scopeId, userId]);
    return rows[0] ? toRow(rows[0]) : null;
}
/** Marks the person deactivated and stores the role snapshot, creating the row for a legacy grant that never had one. */
export async function markDeactivated(client, kind, scopeId, userId, deactivatedBy, previousRoleIds) {
    const { table, scopeColumn } = TARGET[kind];
    await client.query(`INSERT INTO ${table} (${scopeColumn}, user_id, status, deactivated_at, deactivated_by, previous_role_ids)
     VALUES ($1, $2, 'deactivated', now(), $3, $4::uuid[])
     ON CONFLICT (${scopeColumn === 'company_id' ? 'user_id, company_id' : 'ca_firm_id, user_id'})
     DO UPDATE SET status = 'deactivated', deactivated_at = now(), deactivated_by = EXCLUDED.deactivated_by,
                   previous_role_ids = EXCLUDED.previous_role_ids, updated_at = now()`, [scopeId, userId, deactivatedBy, previousRoleIds]);
}
/**
 * Marks the person an active member, clearing any deactivation snapshot. Creates
 * the row when there is none yet: a person joining through an invitation
 * (T-0703) has no membership record until they accept.
 */
export async function markActive(client, kind, scopeId, userId) {
    const { table, scopeColumn } = TARGET[kind];
    await client.query(`INSERT INTO ${table} (${scopeColumn}, user_id, status)
     VALUES ($1, $2, 'active')
     ON CONFLICT (${scopeColumn === 'company_id' ? 'user_id, company_id' : 'ca_firm_id, user_id'})
     DO UPDATE SET status = 'active', deactivated_at = NULL, deactivated_by = NULL, previous_role_ids = '{}', updated_at = now()`, [scopeId, userId]);
}
//# sourceMappingURL=users.members.repository.js.map