const SELECT = `SELECT p.id, p.return_type, p.period, p.status, (p.snapshot IS NOT NULL) AS has_snapshot,
       p.prepared_at, p.prepared_by, pu.full_name AS prepared_by_name,
       p.filed_at, p.filed_by, fu.full_name AS filed_by_name, p.filed_on::text AS filed_on,
       p.arn, p.note, p.setoff_voucher_id, p.payment_voucher_id, p.version, p.updated_at
  FROM gst_return_periods p
  LEFT JOIN users pu ON pu.id = p.prepared_by
  LEFT JOIN users fu ON fu.id = p.filed_by`;
const toRow = (r) => ({
    id: r.id,
    returnType: r.return_type,
    period: r.period,
    status: r.status,
    hasSnapshot: r.has_snapshot,
    preparedAt: r.prepared_at?.toISOString() ?? null,
    preparedBy: r.prepared_by && r.prepared_by_name ? { id: r.prepared_by, name: r.prepared_by_name } : null,
    filedAt: r.filed_at?.toISOString() ?? null,
    filedBy: r.filed_by && r.filed_by_name ? { id: r.filed_by, name: r.filed_by_name } : null,
    filedOn: r.filed_on,
    arn: r.arn,
    note: r.note,
    setoffVoucherId: r.setoff_voucher_id,
    paymentVoucherId: r.payment_voucher_id,
    version: r.version,
    updatedAt: r.updated_at.toISOString(),
});
export async function find(client, companyId, returnType, period, forUpdate = false) {
    const { rows } = await client.query(`${SELECT} WHERE p.company_id = $1 AND p.return_type = $2 AND p.period = $3${forUpdate ? ' FOR UPDATE OF p' : ''}`, [companyId, returnType, period]);
    return rows[0] ? toRow(rows[0]) : null;
}
export async function listForPeriods(client, companyId, periods) {
    const { rows } = await client.query(`${SELECT} WHERE p.company_id = $1 AND p.period = ANY($2::text[])`, [companyId, periods]);
    return rows.map(toRow);
}
export async function readSnapshot(client, companyId, id) {
    const { rows } = await client.query('SELECT snapshot FROM gst_return_periods WHERE company_id = $1 AND id = $2', [companyId, id]);
    return rows[0]?.snapshot ?? null;
}
/** Returns the new row id, or null when a concurrent first transition already created the row (unique conflict). */
export async function insert(client, companyId, returnType, period, w) {
    const { rows } = await client.query(`INSERT INTO gst_return_periods (company_id, return_type, period, status, snapshot, snapshot_hash, prepared_at, prepared_by, filed_at, filed_by, filed_on, arn, note)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11::date, $12, $13)
     ON CONFLICT (company_id, return_type, period) DO NOTHING
     RETURNING id`, [companyId, returnType, period, w.status, w.snapshot === null ? null : JSON.stringify(w.snapshot), w.snapshotHash, w.preparedAt, w.preparedBy, w.filedAt, w.filedBy, w.filedOn, w.arn, w.note]);
    return rows[0]?.id ?? null;
}
export async function update(client, companyId, id, w) {
    await client.query(`UPDATE gst_return_periods
        SET status = $3, snapshot = $4::jsonb, snapshot_hash = $5, prepared_at = $6, prepared_by = $7, filed_at = $8, filed_by = $9,
            filed_on = $10::date, arn = $11, note = $12, version = version + 1, updated_at = now()
      WHERE company_id = $1 AND id = $2`, [companyId, id, w.status, w.snapshot === null ? null : JSON.stringify(w.snapshot), w.snapshotHash, w.preparedAt, w.preparedBy, w.filedAt, w.filedBy, w.filedOn, w.arn, w.note]);
}
/** Keep the stored snapshot untouched (reopen keeps the filed snapshot as the baseline for drift). */
export async function updateKeepSnapshot(client, companyId, id, w) {
    await client.query(`UPDATE gst_return_periods
        SET status = $3, prepared_at = $4, prepared_by = $5, filed_at = $6, filed_by = $7, filed_on = $8::date, arn = $9, note = $10,
            version = version + 1, updated_at = now()
      WHERE company_id = $1 AND id = $2`, [companyId, id, w.status, w.preparedAt, w.preparedBy, w.filedAt, w.filedBy, w.filedOn, w.arn, w.note]);
}
export async function insertEvent(client, companyId, periodId, e) {
    await client.query(`INSERT INTO gst_return_period_events (company_id, period_id, action, snapshot_hash, snapshot, reason, actor_id) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)`, [companyId, periodId, e.action, e.snapshotHash, e.snapshot === null ? null : JSON.stringify(e.snapshot), e.reason, e.actorId]);
}
/** T-1909: remember the draft (or posted) set-off / payment voucher of a period. Bumps the version like every other write. */
export async function setVoucherRef(client, companyId, id, kind, voucherId) {
    const column = kind === 'setoff' ? 'setoff_voucher_id' : 'payment_voucher_id';
    await client.query(`UPDATE gst_return_periods SET ${column} = $3, version = version + 1, updated_at = now() WHERE company_id = $1 AND id = $2`, [companyId, id, voucherId]);
}
//# sourceMappingURL=gst.periods.repository.js.map