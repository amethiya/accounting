const TS = (col) => `to_char(${col} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const D = (col) => `to_char(${col}, 'YYYY-MM-DD')`;
const SELECT = `
  p.id, p.name, p.status, p.paused_reason, p.party_id, c.name AS party_name, p.template,
  p.interval_unit, p.interval_count::int AS interval_count, p.day_of_month::int AS day_of_month,
  ${D('p.start_date')} AS start_date, ${D('p.end_date')} AS end_date, p.max_occurrences,
  ${D('p.next_run_date')} AS next_run_date, p.generated_count, p.owner_user_id, u.full_name AS owner_name,
  ${TS('p.last_run_at')} AS last_run_at, p.last_error_code, ${TS('p.last_error_at')} AS last_error_at,
  p.version, ${TS('p.created_at')} AS created_at
  FROM expense_recurring_profiles p
  LEFT JOIN parties c ON c.company_id = p.company_id AND c.id = p.party_id
  JOIN users u ON u.id = p.owner_user_id`;
function map(r) {
    return {
        id: r.id,
        name: r.name,
        status: r.status,
        pausedReason: r.paused_reason,
        partyId: r.party_id,
        partyName: r.party_name,
        template: r.template,
        intervalUnit: r.interval_unit,
        intervalCount: r.interval_count,
        dayOfMonth: r.day_of_month,
        startDate: r.start_date,
        endDate: r.end_date,
        maxOccurrences: r.max_occurrences,
        nextRunDate: r.next_run_date,
        generatedCount: r.generated_count,
        ownerUserId: r.owner_user_id,
        ownerName: r.owner_name,
        lastRunAt: r.last_run_at,
        lastErrorCode: r.last_error_code,
        lastErrorAt: r.last_error_at,
        version: r.version,
        createdAt: r.created_at,
    };
}
export async function findProfile(client, companyId, id, forUpdate = false) {
    const { rows } = await client.query(`SELECT ${SELECT} WHERE p.company_id = $1 AND p.id = $2${forUpdate ? ' FOR UPDATE OF p' : ''}`, [companyId, id]);
    return rows[0] ? map(rows[0]) : null;
}
const SORT = { name: 'lower(p.name)', nextRunDate: 'p.next_run_date' };
export async function listProfiles(client, companyId, q) {
    const params = [companyId];
    const where = ['p.company_id = $1'];
    const add = (sql, value) => {
        params.push(value);
        where.push(sql.replaceAll('?', `$${params.length}`));
    };
    if (q.status)
        add('p.status = ?::recurring_status', q.status);
    if (q.partyId)
        add('p.party_id = ?::uuid', q.partyId);
    if (q.search)
        add('(p.name ILIKE ? OR c.name ILIKE ?)', `%${q.search.replace(/[\\%_]/g, '\\$&')}%`);
    const whereSql = where.join(' AND ');
    const total = await client.query(`SELECT count(*)::text AS n FROM expense_recurring_profiles p LEFT JOIN parties c ON c.company_id = p.company_id AND c.id = p.party_id WHERE ${whereSql}`, params);
    const dir = q.order === 'asc' ? 'ASC' : 'DESC';
    const { rows } = await client.query(`SELECT ${SELECT} WHERE ${whereSql} ORDER BY ${SORT[q.sort]} ${dir} NULLS LAST, p.created_at, p.id LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`, params);
    return { rows: rows.map(map), total: Number(total.rows[0]?.n ?? '0') };
}
export async function insertProfile(client, companyId, w, userId) {
    const { rows } = await client.query(`INSERT INTO expense_recurring_profiles
       (company_id, name, party_id, template, interval_unit, interval_count, day_of_month, start_date, end_date,
        max_occurrences, next_run_date, owner_user_id, created_by)
     VALUES ($1, $2, $3, $4::jsonb, $5::recurring_unit, $6, $7, $8::date, $9::date, $10, $11::date, $12, $12)
     RETURNING id`, [companyId, w.name, w.partyId, JSON.stringify(w.template), w.intervalUnit, w.intervalCount, w.dayOfMonth, w.startDate, w.endDate, w.maxOccurrences, w.nextRunDate, userId]);
    return rows[0].id;
}
/** A configuration edit: bumps the version, reassigns the owner to the editor (D4) and clears nothing else. */
export async function updateProfile(client, companyId, id, w, userId) {
    await client.query(`UPDATE expense_recurring_profiles SET
       name = $3, party_id = $4, template = $5::jsonb, interval_unit = $6::recurring_unit, interval_count = $7,
       day_of_month = $8, start_date = $9::date, end_date = $10::date, max_occurrences = $11, next_run_date = $12::date,
       owner_user_id = $13, updated_by = $13, updated_at = now(), version = version + 1
     WHERE company_id = $1 AND id = $2`, [companyId, id, w.name, w.partyId, JSON.stringify(w.template), w.intervalUnit, w.intervalCount, w.dayOfMonth, w.startDate, w.endDate, w.maxOccurrences, w.nextRunDate, userId]);
}
/** Lifecycle writes. `status` and `paused_reason` always move together (the table CHECKs it). */
export async function setState(client, companyId, id, s, userId, bumpVersion) {
    await client.query(`UPDATE expense_recurring_profiles SET
       status = $3::recurring_status, paused_reason = $4::recurring_pause_reason, next_run_date = $5::date,
       last_error_code = CASE WHEN $7::boolean THEN NULL WHEN $6::text IS NOT NULL THEN $6 ELSE last_error_code END,
       last_error_at = CASE WHEN $7::boolean THEN NULL WHEN $6::text IS NOT NULL THEN now() ELSE last_error_at END,
       updated_by = $8, updated_at = now(), version = version + CASE WHEN $9::boolean THEN 1 ELSE 0 END
     WHERE company_id = $1 AND id = $2`, [companyId, id, s.status, s.pausedReason, s.nextRunDate, s.lastErrorCode ?? null, s.clearError === true, userId, bumpVersion]);
}
/** Progress after a generation run: not a configuration change, so the version stays. */
export async function recordRun(client, companyId, id, r) {
    await client.query(`UPDATE expense_recurring_profiles SET
       next_run_date = $3::date, generated_count = $4, last_run_at = now(),
       status = CASE WHEN $5::boolean THEN 'ended'::recurring_status ELSE status END,
       last_error_code = NULL, last_error_at = NULL, updated_at = now()
     WHERE company_id = $1 AND id = $2`, [companyId, id, r.nextRunDate, r.generatedCount, r.ended]);
}
/** The expense already generated for this occurrence, if any (the unique index is the backstop). */
export async function findDraftForOccurrence(client, companyId, profileId, occurrence) {
    const { rows } = await client.query(`SELECT id FROM expenses WHERE company_id = $1 AND recurring_profile_id = $2 AND recurring_occurrence = $3::date`, [companyId, profileId, occurrence]);
    return rows[0]?.id ?? null;
}
/** Scan read (platform scope): active profiles due on or before `today`, with the ids the per-profile run needs. */
export async function listDue(client, today) {
    const { rows } = await client.query(`SELECT id, company_id, owner_user_id FROM expense_recurring_profiles
      WHERE status = 'active' AND next_run_date <= $1::date ORDER BY next_run_date, id`, [today]);
    return rows.map((r) => ({ id: r.id, companyId: r.company_id, ownerUserId: r.owner_user_id }));
}
/** Seed lookup by name, within the company. */
export async function findIdByName(client, companyId, name) {
    const { rows } = await client.query(`SELECT id FROM expense_recurring_profiles WHERE company_id = $1 AND name = $2`, [companyId, name]);
    return rows[0]?.id ?? null;
}
/** Category names for the profile view (by id, within the company). */
export async function categoryNames(client, companyId, ids) {
    if (ids.length === 0)
        return new Map();
    const { rows } = await client.query(`SELECT id, name FROM expense_categories WHERE company_id = $1 AND id = ANY($2::uuid[])`, [companyId, ids]);
    return new Map(rows.map((r) => [r.id, r.name]));
}
//# sourceMappingURL=expenses.recurring.repository.js.map