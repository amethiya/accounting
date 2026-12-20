const COLUMNS = `id, company_id, party_id, recipients, subject, body, include_open_items, open_items_snapshot,
  total_due::text AS total_due, status, failure_code, created_by, created_at, sent_at`;
const toRow = (r) => ({
    id: r.id,
    companyId: r.company_id,
    partyId: r.party_id,
    recipients: r.recipients,
    subject: r.subject,
    body: r.body,
    includeOpenItems: r.include_open_items,
    openItemsSnapshot: r.open_items_snapshot,
    totalDue: r.total_due,
    status: r.status,
    failureCode: r.failure_code,
    createdBy: r.created_by,
    createdAt: r.created_at,
    sentAt: r.sent_at,
});
export async function insert(client, input) {
    const { rows } = await client.query(`INSERT INTO payment_reminders (company_id, party_id, recipients, subject, body, include_open_items, open_items_snapshot, total_due, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)
     RETURNING ${COLUMNS}`, [
        input.companyId,
        input.partyId,
        input.recipients,
        input.subject,
        input.body,
        input.includeOpenItems,
        input.openItemsSnapshot === null ? null : JSON.stringify(input.openItemsSnapshot),
        input.totalDue,
        input.createdBy,
    ]);
    return toRow(rows[0]);
}
export async function findById(client, companyId, id) {
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM payment_reminders WHERE company_id = $1 AND id = $2`, [companyId, id]);
    return rows[0] ? toRow(rows[0]) : null;
}
export async function list(client, companyId, filter, page, pageSize) {
    const where = ['company_id = $1'];
    const params = [companyId];
    const add = (sql, value) => {
        params.push(value);
        where.push(sql.replace('?', `$${params.length}`));
    };
    if (filter.partyId)
        add('party_id = ?', filter.partyId);
    if (filter.status)
        add('status = ?', filter.status);
    if (filter.from)
        add(`(created_at AT TIME ZONE 'Asia/Kolkata')::date >= ?::date`, filter.from);
    if (filter.to)
        add(`(created_at AT TIME ZONE 'Asia/Kolkata')::date <= ?::date`, filter.to);
    const clause = where.join(' AND ');
    const count = await client.query(`SELECT count(*)::text AS n FROM payment_reminders WHERE ${clause}`, params);
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM payment_reminders WHERE ${clause}
     ORDER BY created_at DESC, id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, pageSize, (page - 1) * pageSize]);
    return { rows: rows.map(toRow), total: Number(count.rows[0].n) };
}
/** The latest reminder that was actually sent to the party (D10, preview). */
export async function lastSentAt(client, companyId, partyId) {
    const { rows } = await client.query(`SELECT sent_at FROM payment_reminders WHERE company_id = $1 AND party_id = $2 AND status = 'sent' ORDER BY sent_at DESC LIMIT 1`, [companyId, partyId]);
    return rows[0]?.sent_at ?? null;
}
/** D6: the latest queued or sent reminder of the party created on the IST date `today` (failed ones do not count). */
export async function latestActiveOn(client, companyId, partyId, today) {
    const { rows } = await client.query(`SELECT coalesce(sent_at, created_at) AS at FROM payment_reminders
      WHERE company_id = $1 AND party_id = $2 AND status IN ('queued', 'sent')
        AND (created_at AT TIME ZONE 'Asia/Kolkata')::date = $3::date
      ORDER BY created_at DESC LIMIT 1`, [companyId, partyId, today]);
    return rows[0]?.at ?? null;
}
/** D6: how many reminders the company queued in the last hour, and the oldest of them (for the retry hint). */
export async function hourlyUsage(client, companyId) {
    const { rows } = await client.query(`SELECT count(*)::text AS n, min(created_at) AS oldest FROM payment_reminders
      WHERE company_id = $1 AND created_at > now() - interval '1 hour'`, [companyId]);
    return { count: Number(rows[0].n), oldest: rows[0].oldest };
}
/** D10: the latest `sent` time per party, for the party rows of the receivables report. */
export async function lastSentByParty(client, companyId, partyIds) {
    if (partyIds.length === 0)
        return new Map();
    const { rows } = await client.query(`SELECT party_id, max(sent_at) AS at FROM payment_reminders
      WHERE company_id = $1 AND party_id = ANY($2::uuid[]) AND status = 'sent' GROUP BY party_id`, [companyId, partyIds]);
    return new Map(rows.map((r) => [r.party_id, r.at]));
}
/** Worker: only a `queued` row moves. Returns whether this call moved it. */
export async function markSent(client, companyId, id) {
    const { rowCount } = await client.query(`UPDATE payment_reminders SET status = 'sent', sent_at = now(), failure_code = NULL WHERE company_id = $1 AND id = $2 AND status = 'queued'`, [companyId, id]);
    return (rowCount ?? 0) > 0;
}
export async function markFailed(client, companyId, id, failureCode) {
    const { rowCount } = await client.query(`UPDATE payment_reminders SET status = 'failed', failure_code = $3 WHERE company_id = $1 AND id = $2 AND status = 'queued'`, [companyId, id, failureCode]);
    return (rowCount ?? 0) > 0;
}
export async function findTemplate(client, companyId, locale) {
    const { rows } = await client.query(`SELECT locale, subject, body, updated_at FROM payment_reminder_templates WHERE company_id = $1 AND locale = $2`, [companyId, locale]);
    const r = rows[0];
    return r ? { locale: r.locale, subject: r.subject, body: r.body, updatedAt: r.updated_at } : null;
}
export async function upsertTemplate(client, companyId, userId, input) {
    const { rows } = await client.query(`INSERT INTO payment_reminder_templates (company_id, locale, subject, body, updated_by) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (company_id, locale) DO UPDATE SET subject = EXCLUDED.subject, body = EXCLUDED.body, updated_by = EXCLUDED.updated_by, updated_at = now()
     RETURNING locale, subject, body, updated_at`, [companyId, input.locale, input.subject, input.body, userId]);
    const r = rows[0];
    return { locale: r.locale, subject: r.subject, body: r.body, updatedAt: r.updated_at };
}
/** Back to the built-in default: the company's own text is removed (a template is configuration, not correspondence). */
export async function deleteTemplate(client, companyId, locale) {
    const { rowCount } = await client.query(`DELETE FROM payment_reminder_templates WHERE company_id = $1 AND locale = $2`, [companyId, locale]);
    return (rowCount ?? 0) > 0;
}
//# sourceMappingURL=reports.reminders.repository.js.map