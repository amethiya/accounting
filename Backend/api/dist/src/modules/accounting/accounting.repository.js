import { financialYearOf } from './accounting.rules.js';
const VOUCHER_COLUMNS = `id, company_id, financial_year_id, voucher_type, status, voucher_date::text AS voucher_date, number,
  number_seq::text AS number_seq, series_key, narration, reference, reference_date::text AS reference_date, version,
  source_module, source_type, source_id, source_group_id, reverses_voucher_id, idempotency_hash, created_by, created_at,
  posted_by, posted_at, approved_by, voided_by, voided_at, void_reason`;
function mapVoucher(row) {
    return {
        id: row.id,
        companyId: row.company_id,
        financialYearId: row.financial_year_id,
        type: row.voucher_type,
        status: row.status,
        date: row.voucher_date,
        number: row.number,
        numberSeq: row.number_seq,
        seriesKey: row.series_key,
        narration: row.narration,
        reference: row.reference,
        referenceDate: row.reference_date,
        version: row.version,
        sourceModule: row.source_module,
        sourceType: row.source_type,
        sourceId: row.source_id,
        sourceGroupId: row.source_group_id,
        reversesVoucherId: row.reverses_voucher_id,
        idempotencyHash: row.idempotency_hash,
        createdBy: row.created_by,
        createdAt: row.created_at.toISOString(),
        postedBy: row.posted_by,
        postedAt: row.posted_at ? row.posted_at.toISOString() : null,
        approvedBy: row.approved_by,
        voidedBy: row.voided_by,
        voidedAt: row.voided_at ? row.voided_at.toISOString() : null,
        voidReason: row.void_reason,
    };
}
export async function findVoucher(client, companyId, id, forUpdate = false) {
    const { rows } = await client.query(`SELECT ${VOUCHER_COLUMNS} FROM vouchers WHERE company_id = $1 AND id = $2${forUpdate ? ' FOR UPDATE' : ''}`, [companyId, id]);
    return rows[0] ? mapVoucher(rows[0]) : null;
}
export async function findVoucherByIdempotencyKey(client, companyId, key) {
    const { rows } = await client.query(`SELECT ${VOUCHER_COLUMNS} FROM vouchers WHERE company_id = $1 AND idempotency_key = $2`, [companyId, key]);
    return rows[0] ? mapVoucher(rows[0]) : null;
}
export async function findPostedBySource(client, companyId, sourceType, sourceId) {
    const { rows } = await client.query(`SELECT ${VOUCHER_COLUMNS} FROM vouchers WHERE company_id = $1 AND source_type = $2 AND source_id = $3 AND status = 'posted'`, [companyId, sourceType, sourceId]);
    return rows[0] ? mapVoucher(rows[0]) : null;
}
export async function findLiveReversal(client, companyId, voucherId) {
    const { rows } = await client.query(`SELECT ${VOUCHER_COLUMNS} FROM vouchers WHERE company_id = $1 AND reverses_voucher_id = $2 AND status = 'posted'`, [companyId, voucherId]);
    return rows[0] ? mapVoucher(rows[0]) : null;
}
export async function insertVoucher(client, input) {
    const posted = input.status === 'posted';
    const { rows } = await client.query(`INSERT INTO vouchers (company_id, financial_year_id, voucher_type, status, voucher_date, number, number_seq, series_key,
        narration, reference, reference_date, source_module, source_type, source_id, source_group_id, reverses_voucher_id,
        idempotency_key, idempotency_hash, created_by, updated_by, posted_by, posted_at, approved_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$19,$20, ${posted ? 'now()' : 'NULL'}, $21)
     RETURNING ${VOUCHER_COLUMNS}`, [
        input.companyId, input.financialYearId, input.type, input.status, input.date, input.number, input.numberSeq, input.seriesKey,
        input.narration, input.reference, input.referenceDate, input.sourceModule, input.sourceType, input.sourceId, input.sourceGroupId,
        input.reversesVoucherId, input.idempotencyKey, input.idempotencyHash, input.createdBy, input.postedBy, input.approvedBy,
    ]);
    return mapVoucher(rows[0]);
}
/** Edits a draft or posted voucher's header and bumps its version. */
export async function updateVoucherHeader(client, companyId, id, patch) {
    const { rows } = await client.query(`UPDATE vouchers SET
        voucher_type = COALESCE($3::voucher_type, voucher_type),
        financial_year_id = COALESCE($4::uuid, financial_year_id),
        voucher_date = $5, narration = $6, reference = $7, reference_date = $8,
        version = version + 1, updated_by = $9, updated_at = now()
      WHERE company_id = $1 AND id = $2
      RETURNING ${VOUCHER_COLUMNS}`, [companyId, id, patch.type ?? null, patch.financialYearId ?? null, patch.date, patch.narration, patch.reference, patch.referenceDate, patch.updatedBy]);
    return mapVoucher(rows[0]);
}
export async function markDraftPosted(client, companyId, id, input) {
    const { rows } = await client.query(`UPDATE vouchers SET status = 'posted', number = $3, number_seq = $4, series_key = $5, posted_by = $6, posted_at = now(),
        approved_by = $7, version = version + 1, updated_by = $6, updated_at = now()
      WHERE company_id = $1 AND id = $2
      RETURNING ${VOUCHER_COLUMNS}`, [companyId, id, input.number, input.numberSeq, input.seriesKey, input.postedBy, input.approvedBy]);
    return mapVoucher(rows[0]);
}
export async function markDiscarded(client, companyId, id, userId) {
    const { rows } = await client.query(`UPDATE vouchers SET status = 'discarded', version = version + 1, updated_by = $3, updated_at = now()
      WHERE company_id = $1 AND id = $2 RETURNING ${VOUCHER_COLUMNS}`, [companyId, id, userId]);
    return mapVoucher(rows[0]);
}
export async function markVoided(client, companyId, id, userId, reason) {
    const { rows } = await client.query(`UPDATE vouchers SET status = 'voided', voided_by = $3, voided_at = now(), void_reason = $4,
        version = version + 1, updated_by = $3, updated_at = now()
      WHERE company_id = $1 AND id = $2 RETURNING ${VOUCHER_COLUMNS}`, [companyId, id, userId, reason]);
    return mapVoucher(rows[0]);
}
export async function listCurrentLines(client, companyId, voucherId) {
    const { rows } = await client.query(`SELECT id, line_no, ledger_id, debit::text AS debit, credit::text AS credit, line_narration, project_id, cost_centre_id
       FROM voucher_lines WHERE company_id = $1 AND voucher_id = $2 AND superseded_at IS NULL ORDER BY line_no`, [companyId, voucherId]);
    return rows.map((r) => ({
        id: r.id, lineNo: r.line_no, ledgerId: r.ledger_id, debit: r.debit, credit: r.credit,
        narration: r.line_narration, projectId: r.project_id, costCentreId: r.cost_centre_id,
    }));
}
export async function insertLines(client, companyId, voucherId, voucherVersion, lines) {
    // One statement for all lines; amounts are bound as decimal strings.
    await client.query(`INSERT INTO voucher_lines (company_id, voucher_id, voucher_version, line_no, ledger_id, debit, credit, line_narration, project_id, cost_centre_id)
     SELECT $1::uuid, $2::uuid, $3::int, t.line_no, t.ledger_id, t.debit, t.credit, t.narration, t.project_id, t.cost_centre_id
       FROM unnest($4::int[], $5::uuid[], $6::numeric[], $7::numeric[], $8::text[], $9::uuid[], $10::uuid[])
         AS t(line_no, ledger_id, debit, credit, narration, project_id, cost_centre_id)
      ORDER BY t.line_no`, [
        companyId,
        voucherId,
        voucherVersion,
        lines.map((_l, i) => i + 1),
        lines.map((l) => l.ledgerId),
        lines.map((l) => l.debit.toFixed(2)),
        lines.map((l) => l.credit.toFixed(2)),
        lines.map((l) => l.narration),
        lines.map((l) => l.projectId),
        lines.map((l) => l.costCentreId),
    ]);
}
/** D2: lines are never updated or deleted, only superseded. */
export async function supersedeCurrentLines(client, companyId, voucherId) {
    await client.query(`UPDATE voucher_lines SET superseded_at = now() WHERE company_id = $1 AND voucher_id = $2 AND superseded_at IS NULL`, [companyId, voucherId]);
}
// ---------------------------------------------------------------- versions
export async function insertVersion(client, input) {
    await client.query(`INSERT INTO voucher_versions (company_id, voucher_id, version, event, snapshot, reason, actor_id)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)`, [input.companyId, input.voucherId, input.version, input.event, JSON.stringify(input.snapshot), input.reason, input.actorId]);
}
export async function listVersions(client, companyId, voucherId) {
    const { rows } = await client.query(`SELECT id, voucher_id, version, event, snapshot, reason, actor_id, created_at
       FROM voucher_versions WHERE company_id = $1 AND voucher_id = $2 ORDER BY created_at, version`, [companyId, voucherId]);
    return rows.map((r) => ({
        id: r.id, voucherId: r.voucher_id, version: r.version, event: r.event, snapshot: r.snapshot,
        reason: r.reason, actorId: r.actor_id, createdAt: r.created_at.toISOString(),
    }));
}
const LIST_SORT = { date: 'v.voucher_date', number: 'v.number', createdAt: 'v.created_at' };
export async function listVouchers(client, companyId, query) {
    const params = [companyId];
    const where = ['v.company_id = $1'];
    const add = (sql, value) => {
        params.push(value);
        where.push(sql.replace('?', `$${params.length}`));
    };
    if (query.status)
        add('v.status = ?', query.status);
    if (query.type)
        add('v.voucher_type = ?', query.type);
    if (query.dateFrom)
        add('v.voucher_date >= ?', query.dateFrom);
    if (query.dateTo)
        add('v.voucher_date <= ?', query.dateTo);
    if (query.search) {
        params.push(`%${query.search}%`);
        where.push(`(v.number ILIKE $${params.length} OR v.narration ILIKE $${params.length} OR v.reference ILIKE $${params.length})`);
    }
    let orderBy = 'v.voucher_date DESC, v.created_at DESC';
    if (query.sort) {
        const [field, dir] = query.sort.split(':');
        const column = field ? LIST_SORT[field] : undefined;
        if (column && (dir === 'asc' || dir === 'desc'))
            orderBy = `${column} ${dir}, v.id ASC`;
    }
    const whereSql = `WHERE ${where.join(' AND ')}`;
    const total = await client.query(`SELECT count(*)::text AS count FROM vouchers v ${whereSql}`, params);
    const { rows } = await client.query(`SELECT v.id, v.voucher_type, v.status, v.voucher_date::text AS voucher_date, v.number, v.narration, v.reference,
            COALESCE((SELECT sum(l.debit) FROM voucher_lines l WHERE l.company_id = v.company_id AND l.voucher_id = v.id AND l.superseded_at IS NULL), 0)::text AS total,
            v.version, v.source_module, v.source_type, v.financial_year_id, v.created_at, v.posted_at
       FROM vouchers v ${whereSql}
      ORDER BY ${orderBy}
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, query.pageSize, (query.page - 1) * query.pageSize]);
    const count = Number.parseInt(total.rows[0]?.count ?? '0', 10);
    return {
        data: rows.map((r) => ({
            id: r.id, type: r.voucher_type, status: r.status, date: r.voucher_date, number: r.number, narration: r.narration,
            reference: r.reference, total: r.total, version: r.version, sourceModule: r.source_module, sourceType: r.source_type,
            financialYearId: r.financial_year_id, createdAt: r.created_at.toISOString(), postedAt: r.posted_at ? r.posted_at.toISOString() : null,
        })),
        page: query.page,
        pageSize: query.pageSize,
        total: count,
        totalPages: Math.max(1, Math.ceil(count / query.pageSize)),
    };
}
// ------------------------------------------------- settings, years, clock
/** `companies.financial_year_start_month`: a single-column read (accounting never imports tenancy). */
export async function getFyStartMonth(client, companyId) {
    const { rows } = await client.query(`SELECT financial_year_start_month::int AS m FROM companies WHERE id = $1`, [companyId]);
    if (!rows[0])
        throw new Error('getFyStartMonth: company not visible in this session.');
    return rows[0].m;
}
/** Today in the books' timezone (India), as YYYY-MM-DD. */
export async function today(client) {
    const { rows } = await client.query(`SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date)::text AS d`);
    return rows[0].d;
}
export async function findSettings(client, companyId, forUpdate = false) {
    const { rows } = await client.query(`SELECT books_start_date::text AS books_start_date, locked_through::text AS locked_through
       FROM accounting_settings WHERE company_id = $1${forUpdate ? ' FOR UPDATE' : ''}`, [companyId]);
    return rows[0] ? { booksStartDate: rows[0].books_start_date, lockedThrough: rows[0].locked_through } : null;
}
export async function insertSettingsIfAbsent(client, companyId, booksStartDate) {
    await client.query(`INSERT INTO accounting_settings (company_id, books_start_date) VALUES ($1, $2) ON CONFLICT (company_id) DO NOTHING`, [companyId, booksStartDate]);
}
export async function updateBooksStart(client, companyId, date, userId) {
    await client.query(`UPDATE accounting_settings SET books_start_date = $2, updated_at = now(), updated_by = $3 WHERE company_id = $1`, [companyId, date, userId]);
}
export async function updateLockedThrough(client, companyId, date, userId) {
    await client.query(`UPDATE accounting_settings SET locked_through = $2, updated_at = now(), updated_by = $3 WHERE company_id = $1`, [companyId, date, userId]);
}
const FY_COLUMNS = `id, start_date::text AS start_date, end_date::text AS end_date, label, status`;
function mapFy(row, token) {
    return { id: row.id, startDate: row.start_date, endDate: row.end_date, label: row.label, token, status: row.status };
}
/** Inserts the FY if absent (concurrent callers are safe) and returns it. */
export async function ensureFinancialYearRow(client, companyId, fy) {
    await client.query(`INSERT INTO financial_years (company_id, start_date, end_date, label) VALUES ($1, $2, $3, $4)
     ON CONFLICT (company_id, start_date) DO NOTHING`, [companyId, fy.startDate, fy.endDate, fy.label]);
    const { rows } = await client.query(`SELECT ${FY_COLUMNS} FROM financial_years WHERE company_id = $1 AND start_date = $2`, [companyId, fy.startDate]);
    return mapFy(rows[0], fy.token);
}
export async function findFinancialYearById(client, companyId, id, token) {
    const { rows } = await client.query(`SELECT ${FY_COLUMNS} FROM financial_years WHERE company_id = $1 AND id = $2`, [companyId, id]);
    return rows[0] ? mapFy(rows[0], token) : null;
}
/** T-1202: every financial-year row of the company, oldest first. */
export async function listFinancialYears(client, companyId, startMonth) {
    const { rows } = await client.query(`SELECT ${FY_COLUMNS} FROM financial_years WHERE company_id = $1 ORDER BY start_date`, [companyId]);
    return rows.map((r) => mapFy(r, financialYearOf(r.start_date, startMonth).token));
}
/** Read-only lookup for the dry run (`validateVoucher` writes nothing). */
export async function findFinancialYearByStart(client, companyId, fy) {
    const { rows } = await client.query(`SELECT ${FY_COLUMNS} FROM financial_years WHERE company_id = $1 AND start_date = $2`, [companyId, fy.startDate]);
    return rows[0] ? mapFy(rows[0], fy.token) : null;
}
/**
 * D3: fire the deferred balance triggers now, inside the service call, so an
 * unbalanced voucher is a typed error and not a COMMIT failure; then defer
 * them again so a second voucher in the same transaction is not tripped by
 * its own first line.
 */
export async function checkBalanceNow(client) {
    await client.query('SET CONSTRAINTS accounting_balance_lines, accounting_balance_vouchers IMMEDIATE');
    await client.query('SET CONSTRAINTS accounting_balance_lines, accounting_balance_vouchers DEFERRED');
}
/** The few fields another module shows next to its own row (T-0803). Missing ids are absent. */
export async function findVoucherRefs(client, companyId, ids) {
    if (ids.length === 0)
        return [];
    const { rows } = await client.query(`SELECT id, voucher_type AS type, status, number, version FROM vouchers WHERE company_id = $1 AND id = ANY($2::uuid[])`, [companyId, ids]);
    return rows;
}
// ------------------------------------------------------- ledger defaults (T-1301 D7)
/** `key -> ledger id` for the requested keys that are already provisioned. */
export async function getLedgerDefaults(client, companyId, keys) {
    const { rows } = await client.query(`SELECT key, ledger_id FROM accounting_ledger_defaults WHERE company_id = $1 AND key = ANY($2::text[])`, [companyId, keys]);
    return new Map(rows.map((r) => [r.key, r.ledger_id]));
}
/** Serialises concurrent first-use provisioning for one company; released at COMMIT or ROLLBACK. */
export async function lockLedgerDefaults(client, companyId) {
    await client.query(`SELECT pg_advisory_xact_lock(hashtextextended('accounting_ledger_defaults:' || $1::text, 0))`, [companyId]);
}
export async function insertLedgerDefault(client, companyId, key, ledgerId, userId) {
    await client.query(`INSERT INTO accounting_ledger_defaults (company_id, key, ledger_id, updated_by) VALUES ($1, $2, $3, $4)
     ON CONFLICT (company_id, key) DO NOTHING`, [companyId, key, ledgerId, userId]);
}
/**
 * Posted vouchers with current lines on `ledgerId`, one row each, zero nets omitted. Either a date window (`to`, `from`)
 * or an explicit `voucherIds` set. Read-only, company-filtered; oldest first, capped by `limit`.
 */
export async function listLedgerVoucherNets(client, companyId, ledgerId, opts) {
    const params = [companyId, ledgerId];
    const where = ['v.company_id = $1', `v.status = 'posted'`];
    if (opts.to) {
        params.push(opts.to);
        where.push(`v.voucher_date <= $${params.length}::date`);
    }
    if (opts.from) {
        params.push(opts.from);
        where.push(`v.voucher_date >= $${params.length}::date`);
    }
    if (opts.voucherIds) {
        params.push(opts.voucherIds);
        where.push(`v.id = ANY($${params.length}::uuid[])`);
    }
    const limit = opts.limit ? ` LIMIT ${Math.trunc(opts.limit)}` : '';
    const { rows } = await client.query(`SELECT v.id::text AS "voucherId", v.number, v.voucher_type::text AS type, v.voucher_date::text AS date, v.reference, v.reference_date::text AS "referenceDate",
            v.narration, sum(l.debit - l.credit)::text AS amount, v.source_module AS "sourceModule", v.source_type AS "sourceType", v.source_id::text AS "sourceId"
       FROM vouchers v
       JOIN voucher_lines l ON l.company_id = v.company_id AND l.voucher_id = v.id AND l.superseded_at IS NULL AND l.ledger_id = $2
      WHERE ${where.join(' AND ')}
      GROUP BY v.id
     HAVING sum(l.debit - l.credit) <> 0
      ORDER BY v.voucher_date, v.number, v.id${limit}`, params);
    return rows;
}
const SETTLEABLE_SELECT = `
  SELECT v.id, v.number, to_char(v.voucher_date, 'YYYY-MM-DD') AS voucher_date, v.voucher_type, v.status,
         v.source_type, v.source_id, v.narration,
         EXISTS (SELECT 1 FROM vouchers r WHERE r.company_id = v.company_id AND r.reverses_voucher_id = v.id AND r.status = 'posted') AS reversed,
         COALESCE((SELECT json_agg(json_build_object('lineNo', l.line_no, 'ledgerId', l.ledger_id, 'debit', l.debit::text, 'credit', l.credit::text) ORDER BY l.line_no)
                     FROM voucher_lines l WHERE l.company_id = v.company_id AND l.voucher_id = v.id AND l.superseded_at IS NULL), '[]'::json) AS lines
    FROM vouchers v`;
function mapSettleable(r) {
    return {
        id: r.id, number: r.number, date: r.voucher_date, voucherType: r.voucher_type, status: r.status,
        sourceType: r.source_type, sourceId: r.source_id, reversed: r.reversed, narration: r.narration, lines: r.lines,
    };
}
export async function findSettleableVoucher(client, companyId, id, forUpdate) {
    if (forUpdate) {
        // Same row lock as lockVoucher; taken first so the aggregate subqueries below read a stable voucher.
        await client.query('SELECT 1 FROM vouchers WHERE company_id = $1 AND id = $2 FOR UPDATE', [companyId, id]);
    }
    const { rows } = await client.query(`${SETTLEABLE_SELECT} WHERE v.company_id = $1 AND v.id = $2`, [companyId, id]);
    return rows[0] ? mapSettleable(rows[0]) : null;
}
export async function listSettleableVouchers(client, companyId, filter) {
    if (filter.ledgerIds.length === 0)
        return [];
    const params = [companyId, filter.ledgerIds];
    let where = `v.company_id = $1 AND v.status = 'posted' AND v.voucher_type IN ('receipt','payment','journal')
    AND (v.source_type IS NULL OR v.source_type = 'statement_txn')
    AND NOT EXISTS (SELECT 1 FROM vouchers r WHERE r.company_id = v.company_id AND r.reverses_voucher_id = v.id AND r.status = 'posted')
    AND EXISTS (SELECT 1 FROM voucher_lines pl WHERE pl.company_id = v.company_id AND pl.voucher_id = v.id AND pl.superseded_at IS NULL AND pl.ledger_id = ANY($2::uuid[]))`;
    if (filter.from) {
        params.push(filter.from);
        where += ` AND v.voucher_date >= $${params.length}`;
    }
    if (filter.to) {
        params.push(filter.to);
        where += ` AND v.voucher_date <= $${params.length}`;
    }
    if (filter.voucherIds) {
        params.push(filter.voucherIds);
        where += ` AND v.id = ANY($${params.length}::uuid[])`;
    }
    const { rows } = await client.query(`${SETTLEABLE_SELECT} WHERE ${where} ORDER BY v.voucher_date DESC, v.number DESC, v.id`, params);
    return rows.map(mapSettleable);
}
//# sourceMappingURL=accounting.repository.js.map