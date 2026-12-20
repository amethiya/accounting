const KINDS = {
    statement: {
        table: 'statement_uploads',
        keyColumn: 'file_key',
        sizeColumn: 'file_size_bytes',
        due: "status = 'discarded' AND discarded_at < now() - make_interval(days => $1) AND file_purged_at IS NULL",
    },
    receipt: {
        table: 'expense_receipts',
        keyColumn: 'storage_key',
        sizeColumn: 'size_bytes',
        due: 'deleted_at < now() - make_interval(days => $1) AND file_purged_at IS NULL',
    },
    attachment: {
        table: 'purchase_attachments',
        keyColumn: 'storage_key',
        sizeColumn: 'size_bytes',
        due: 'deleted_at < now() - make_interval(days => $1) AND file_purged_at IS NULL',
    },
};
/** Due rows, locked so a concurrent run skips them (SKIP LOCKED). */
export async function lockCandidates(client, kind, days, limit) {
    const k = KINDS[kind];
    const { rows } = await client.query(`SELECT id, company_id, ${k.keyColumn} AS storage_key, ${k.sizeColumn} AS size_bytes
       FROM ${k.table} WHERE ${k.due} ORDER BY id LIMIT $2 FOR UPDATE SKIP LOCKED`, [days, limit]);
    return rows.map((r) => ({ id: r.id, companyId: r.company_id, storageKey: r.storage_key, sizeBytes: Number(r.size_bytes) }));
}
export async function stampPurged(client, kind, id) {
    await client.query(`UPDATE ${KINDS[kind].table} SET file_purged_at = now() WHERE id = $1 AND file_purged_at IS NULL`, [id]);
}
export async function countDue(client, kind, days) {
    const { rows } = await client.query(`SELECT count(*) AS n FROM ${KINDS[kind].table} WHERE ${KINDS[kind].due}`, [days]);
    return Number(rows[0]?.n ?? 0);
}
export async function tryAdvisoryLock(client, key) {
    const { rows } = await client.query('SELECT pg_try_advisory_lock($1) AS ok', [key]);
    return rows[0]?.ok === true;
}
export async function advisoryUnlock(client, key) {
    await client.query('SELECT pg_advisory_unlock($1)', [key]);
}
const RUN_COLUMNS = `id, started_at, finished_at, trigger, status, statement_files, receipt_files, attachment_files, bytes_freed, errors`;
const toRun = (r) => ({
    id: r.id,
    startedAt: r.started_at.toISOString(),
    finishedAt: r.finished_at ? r.finished_at.toISOString() : null,
    trigger: r.trigger,
    status: r.status,
    statementFiles: r.statement_files,
    receiptFiles: r.receipt_files,
    attachmentFiles: r.attachment_files,
    bytesFreed: Number(r.bytes_freed),
    errors: r.errors,
});
export async function insertRun(client, trigger) {
    const { rows } = await client.query("INSERT INTO file_retention_runs (trigger, status) VALUES ($1, 'running') RETURNING id", [trigger]);
    return rows[0].id;
}
export async function finishRun(client, id, status, totals, errorSample) {
    await client.query(`UPDATE file_retention_runs SET finished_at = now(), status = $2, statement_files = $3, receipt_files = $4,
       attachment_files = $5, bytes_freed = $6, errors = $7, error_sample = $8 WHERE id = $1`, [id, status, totals.statementFiles, totals.receiptFiles, totals.attachmentFiles, totals.bytesFreed, totals.errors, errorSample]);
}
export async function listRuns(client, limit) {
    const { rows } = await client.query(`SELECT ${RUN_COLUMNS} FROM file_retention_runs ORDER BY started_at DESC LIMIT $1`, [limit]);
    return rows.map(toRun);
}
//# sourceMappingURL=retention.repository.js.map