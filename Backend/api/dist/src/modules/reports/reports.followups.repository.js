const COLUMNS = `id, company_id, party_id, side, due_on::text AS due_on, note, assigned_to, status, closed_at, closed_by,
  version, created_by, created_at, updated_at`;
const toRow = (r) => ({
    id: r.id,
    companyId: r.company_id,
    partyId: r.party_id,
    side: r.side,
    dueOn: r.due_on,
    note: r.note,
    assignedTo: r.assigned_to,
    status: r.status,
    closedAt: r.closed_at,
    closedBy: r.closed_by,
    version: r.version,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
});
export async function insert(client, input) {
    const { rows } = await client.query(`INSERT INTO payment_follow_ups (company_id, party_id, side, due_on, note, assigned_to, created_by)
     VALUES ($1, $2, $3, $4::date, $5, $6, $7) RETURNING ${COLUMNS}`, [input.companyId, input.partyId, input.side, input.dueOn, input.note, input.assignedTo, input.createdBy]);
    return toRow(rows[0]);
}
/** A follow-up of this side (an id used on the other side's route is simply absent). `lock` takes FOR UPDATE. */
export async function findOnSide(client, companyId, side, id, lock = false) {
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM payment_follow_ups WHERE company_id = $1 AND side = $2 AND id = $3${lock ? ' FOR UPDATE' : ''}`, [companyId, side, id]);
    return rows[0] ? toRow(rows[0]) : null;
}
export async function update(client, companyId, id, expectedVersion, patch) {
    const { rows } = await client.query(`UPDATE payment_follow_ups
        SET due_on = coalesce($4::date, due_on), note = coalesce($5, note), assigned_to = coalesce($6::uuid, assigned_to),
            version = version + 1, updated_at = now()
      WHERE company_id = $1 AND id = $2 AND version = $3 AND status = 'open'
      RETURNING ${COLUMNS}`, [companyId, id, expectedVersion, patch.dueOn ?? null, patch.note ?? null, patch.assignedTo ?? null]);
    return rows[0] ? toRow(rows[0]) : null;
}
export async function close(client, companyId, id, expectedVersion, outcome, userId) {
    const { rows } = await client.query(`UPDATE payment_follow_ups
        SET status = $4, closed_at = now(), closed_by = $5, version = version + 1, updated_at = now()
      WHERE company_id = $1 AND id = $2 AND version = $3 AND status = 'open'
      RETURNING ${COLUMNS}`, [companyId, id, expectedVersion, outcome, userId]);
    return rows[0] ? toRow(rows[0]) : null;
}
export async function list(client, companyId, filter, page, pageSize) {
    const where = ['company_id = $1', 'side = ANY($2::text[])', 'status = $3'];
    const params = [companyId, filter.sides, filter.status];
    const add = (sql, value) => {
        params.push(value);
        where.push(sql.replace('?', `$${params.length}`));
    };
    if (filter.assignedTo)
        add('assigned_to = ?::uuid', filter.assignedTo);
    if (filter.dueBy)
        add('due_on <= ?::date', filter.dueBy);
    if (filter.partyId)
        add('party_id = ?::uuid', filter.partyId);
    const clause = where.join(' AND ');
    const count = await client.query(`SELECT count(*)::text AS n FROM payment_follow_ups WHERE ${clause}`, params);
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM payment_follow_ups WHERE ${clause}
     ORDER BY due_on, created_at, id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, pageSize, (page - 1) * pageSize]);
    return { rows: rows.map(toRow), total: Number(count.rows[0].n) };
}
/** D9: counts of open follow-ups on the sides the caller may see, by due date against the IST `today`. */
export async function summary(client, companyId, sides, userId, today) {
    const { rows } = await client.query(`SELECT count(*) FILTER (WHERE due_on = $4::date)::text AS due_today,
            count(*) FILTER (WHERE due_on < $4::date)::text AS overdue,
            count(*) FILTER (WHERE due_on <= $4::date AND assigned_to = $3::uuid)::text AS mine
       FROM payment_follow_ups WHERE company_id = $1 AND side = ANY($2::text[]) AND status = 'open'`, [companyId, sides, userId, today]);
    const r = rows[0];
    return { dueToday: Number(r.due_today), overdue: Number(r.overdue), assignedToMeDue: Number(r.mine) };
}
/** D10: the earliest open follow-up per party on one side. */
export async function earliestOpenByParty(client, companyId, side, partyIds) {
    if (partyIds.length === 0)
        return new Map();
    const { rows } = await client.query(`SELECT DISTINCT ON (party_id) party_id, id, due_on::text AS due_on FROM payment_follow_ups
      WHERE company_id = $1 AND side = $2 AND status = 'open' AND party_id = ANY($3::uuid[])
      ORDER BY party_id, due_on, created_at, id`, [companyId, side, partyIds]);
    return new Map(rows.map((r) => [r.party_id, { id: r.id, dueOn: r.due_on }]));
}
//# sourceMappingURL=reports.followups.repository.js.map