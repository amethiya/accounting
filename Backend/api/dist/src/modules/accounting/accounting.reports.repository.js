/**
 * Read-side SQL for the accounting API (T-0802). Every statement carries an
 * explicit `company_id` on top of forced RLS (HANDOFF §9.8). Everything that
 * means "in the books" reads `posted_voucher_lines` (T-0801 D2); NUMERIC leaves
 * the database as text and dates as text, so nothing here becomes a JS number
 * or a JS Date (HANDOFF §9.7). Sums happen in Postgres; the service adds them
 * further only with decimal.js.
 */
// ------------------------------------------------------------------- users
/**
 * Display names for the people on a voucher. `users` is the global identity
 * table, read by name only (the Statement module reads it the same way).
 */
export async function listUserNames(client, ids) {
    const unique = [...new Set(ids)];
    if (unique.length === 0)
        return new Map();
    const { rows } = await client.query(`SELECT id, full_name FROM users WHERE id = ANY($1::uuid[])`, [unique]);
    return new Map(rows.map((r) => [r.id, r.full_name]));
}
function whereOf(companyId, filter) {
    const params = [companyId];
    const where = ['v.company_id = $1'];
    const add = (sql, value) => {
        params.push(value);
        where.push(sql.replaceAll('?', `$${params.length}`));
    };
    add('v.status = ANY(?::voucher_status[])', filter.statuses);
    if (filter.type)
        add('v.voucher_type = ?::voucher_type', filter.type);
    if (filter.dateFrom)
        add('v.voucher_date >= ?::date', filter.dateFrom);
    if (filter.dateTo)
        add('v.voucher_date <= ?::date', filter.dateTo);
    if (filter.ledgerId) {
        add(`EXISTS (SELECT 1 FROM voucher_lines fl WHERE fl.company_id = v.company_id AND fl.voucher_id = v.id
                  AND fl.superseded_at IS NULL AND fl.ledger_id = ?::uuid)`, filter.ledgerId);
    }
    if (filter.searchPattern) {
        add(`(v.number ILIKE ? OR v.narration ILIKE ? OR v.reference ILIKE ?)`, `%${filter.searchPattern}%`);
    }
    return { sql: `WHERE ${where.join(' AND ')}`, params };
}
/** `orderBy` is built by the service from a whitelist, never from client text. */
export async function listVoucherRows(client, companyId, filter, orderBy, page, pageSize) {
    const { sql, params } = whereOf(companyId, filter);
    const count = await client.query(`SELECT count(*)::text AS n FROM vouchers v ${sql}`, params);
    const { rows } = await client.query(`SELECT v.id, v.voucher_type, v.status, v.voucher_date::text AS voucher_date, v.number, v.narration, v.reference,
            COALESCE((SELECT sum(l.debit) FROM voucher_lines l
                       WHERE l.company_id = v.company_id AND l.voucher_id = v.id AND l.superseded_at IS NULL), 0)::text AS amount,
            v.version, v.source_module, v.source_type, v.source_id, v.source_group_id, v.reverses_voucher_id,
            (SELECT r.id FROM vouchers r WHERE r.company_id = v.company_id AND r.reverses_voucher_id = v.id AND r.status = 'posted') AS reversed_by,
            v.created_by, v.posted_at
       FROM vouchers v ${sql}
      ORDER BY ${orderBy}
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, pageSize, (page - 1) * pageSize]);
    return {
        total: Number.parseInt(count.rows[0]?.n ?? '0', 10),
        rows: rows.map((r) => ({
            id: r.id,
            type: r.voucher_type,
            status: r.status,
            date: r.voucher_date,
            number: r.number,
            narration: r.narration,
            reference: r.reference,
            amount: r.amount,
            version: r.version,
            sourceModule: r.source_module,
            sourceType: r.source_type,
            sourceId: r.source_id,
            sourceGroupId: r.source_group_id,
            reversesVoucherId: r.reverses_voucher_id,
            reversedByVoucherId: r.reversed_by,
            createdBy: r.created_by,
            postedAt: r.posted_at ? r.posted_at.toISOString() : null,
        })),
    };
}
/** Current lines of many vouchers at once (the day book page). */
export async function listCurrentLinesFor(client, companyId, voucherIds) {
    if (voucherIds.length === 0)
        return [];
    const { rows } = await client.query(`SELECT voucher_id, line_no, ledger_id, debit::text AS debit, credit::text AS credit, line_narration, project_id, cost_centre_id
       FROM voucher_lines
      WHERE company_id = $1 AND voucher_id = ANY($2::uuid[]) AND superseded_at IS NULL
      ORDER BY voucher_id, line_no`, [companyId, voucherIds]);
    return rows.map((r) => ({
        voucherId: r.voucher_id, lineNo: r.line_no, ledgerId: r.ledger_id, debit: r.debit, credit: r.credit,
        narration: r.line_narration, projectId: r.project_id, costCentreId: r.cost_centre_id,
    }));
}
/** Σ debit and Σ credit of POSTED lines in a date range (the day book footer). */
export async function postedTotals(client, companyId, range) {
    const { rows } = await client.query(`SELECT COALESCE(sum(debit), 0)::text AS d, COALESCE(sum(credit), 0)::text AS c
       FROM posted_voucher_lines
      WHERE company_id = $1 AND voucher_date >= $2::date AND voucher_date <= $3::date
        AND ($4::voucher_type IS NULL OR voucher_type = $4::voucher_type)`, [companyId, range.dateFrom, range.dateTo, range.type ?? null]);
    return { debit: rows[0]?.d ?? '0', credit: rows[0]?.c ?? '0' };
}
/**
 * Per-ledger sums of posted lines dated on or before `to` (null = no upper
 * bound), both overall and since `since`. One aggregate in Postgres.
 */
export async function sumByLedger(client, companyId, range) {
    const { rows } = await client.query(`SELECT ledger_id,
            sum(debit)::text AS da, sum(credit)::text AS ca,
            COALESCE(sum(debit) FILTER (WHERE $3::date IS NOT NULL AND voucher_date >= $3::date), 0)::text AS ds,
            COALESCE(sum(credit) FILTER (WHERE $3::date IS NOT NULL AND voucher_date >= $3::date), 0)::text AS cs
       FROM posted_voucher_lines
      WHERE company_id = $1 AND ($2::date IS NULL OR voucher_date <= $2::date) AND ($4::uuid IS NULL OR ledger_id = $4::uuid)
      GROUP BY ledger_id`, [companyId, range.to, range.since, range.ledgerId ?? null]);
    return new Map(rows.map((r) => [r.ledger_id, { debitAll: r.da, creditAll: r.ca, debitSince: r.ds, creditSince: r.cs }]));
}
/** Σ debit and Σ credit per ledger over [from, to] inclusive. */
export async function movementByLedger(client, companyId, range) {
    const { rows } = await client.query(`SELECT ledger_id, sum(debit)::text AS d, sum(credit)::text AS c
       FROM posted_voucher_lines
      WHERE company_id = $1 AND voucher_date >= $2::date AND voucher_date <= $3::date AND ($4::uuid IS NULL OR ledger_id = $4::uuid)
      GROUP BY ledger_id`, [companyId, range.from, range.to, range.ledgerId ?? null]);
    return new Map(rows.map((r) => [r.ledger_id, { debit: r.d, credit: r.c }]));
}
/** T-1907: Σ debit and Σ credit per ledger over [from, to] inclusive, for the given ledgers only (one grouped query). */
export async function movementForLedgers(client, companyId, ledgerIds, range) {
    if (ledgerIds.length === 0)
        return [];
    const { rows } = await client.query(`SELECT ledger_id, sum(debit)::text AS d, sum(credit)::text AS c
       FROM posted_voucher_lines
      WHERE company_id = $1 AND voucher_date >= $2::date AND voucher_date <= $3::date AND ledger_id = ANY($4::uuid[])
      GROUP BY ledger_id`, [companyId, range.from, range.to, ledgerIds]);
    return rows.map((r) => ({ ledgerId: r.ledger_id, debit: r.d, credit: r.c }));
}
/**
 * T-1705 D7: every line of every posted, non-voided voucher dated in the range that has at least one line on a flagged
 * (non-cash expense) ledger. Signed, debit positive. The service splits flagged, counter, cash and P&L lines.
 */
export async function nonCashCounterLines(client, companyId, range, flaggedLedgerIds) {
    if (flaggedLedgerIds.length === 0)
        return [];
    const { rows } = await client.query(`SELECT voucher_id, ledger_id, (debit - credit)::text AS amount
       FROM posted_voucher_lines
      WHERE company_id = $1 AND voucher_date >= $2::date AND voucher_date <= $3::date
        AND voucher_id IN (
          SELECT voucher_id FROM posted_voucher_lines
           WHERE company_id = $1 AND voucher_date >= $2::date AND voucher_date <= $3::date AND ledger_id = ANY($4::uuid[]))`, [companyId, range.from, range.to, flaggedLedgerIds]);
    return rows.map((r) => ({ voucherId: r.voucher_id, ledgerId: r.ledger_id, amount: r.amount }));
}
/**
 * One page of a ledger's posted lines with a window-function running total
 * (T-0802 D8). `restartPerFy` partitions the window by financial year for
 * income and expense ledgers.
 */
export async function listStatementRows(client, companyId, q) {
    const { rows } = await client.query(`WITH r AS (
       SELECT l.voucher_id, l.voucher_date, l.voucher_type, l.number, l.line_no, l.financial_year_id, l.debit, l.credit,
              COALESCE(l.line_narration, v.narration) AS narration
         FROM posted_voucher_lines l
         JOIN vouchers v ON v.company_id = l.company_id AND v.id = l.voucher_id
        WHERE l.company_id = $1 AND l.ledger_id = $2 AND l.voucher_date >= $3::date AND l.voucher_date <= $4::date
     ), run AS (
       SELECT r.*,
              sum(r.debit - r.credit) OVER (
                PARTITION BY (CASE WHEN $5::boolean THEN r.financial_year_id END)
                ORDER BY r.voucher_date, r.voucher_id, r.line_no
                ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS cum,
              count(*) OVER () AS total_rows
         FROM r
     )
     SELECT run.voucher_id, run.voucher_date::text AS voucher_date, run.voucher_type, run.number, run.financial_year_id,
            run.narration, run.debit::text AS debit, run.credit::text AS credit, run.cum::text AS cum, run.total_rows::text AS total_rows,
            ARRAY(SELECT o.ledger_id FROM voucher_lines o
                   WHERE o.company_id = $1 AND o.voucher_id = run.voucher_id AND o.superseded_at IS NULL AND o.ledger_id <> $2
                   GROUP BY o.ledger_id ORDER BY sum(o.debit + o.credit) DESC, o.ledger_id LIMIT 3) AS counter_ids,
            (SELECT count(DISTINCT o.ledger_id)::int FROM voucher_lines o
              WHERE o.company_id = $1 AND o.voucher_id = run.voucher_id AND o.superseded_at IS NULL AND o.ledger_id <> $2) AS counter_count
       FROM run
      ORDER BY run.voucher_date, run.voucher_id, run.line_no
      LIMIT $6 OFFSET $7`, [companyId, q.ledgerId, q.from, q.to, q.restartPerFy, q.pageSize, (q.page - 1) * q.pageSize]);
    return {
        total: rows[0] ? Number.parseInt(rows[0].total_rows, 10) : 0,
        rows: rows.map((r) => ({
            voucherId: r.voucher_id,
            date: r.voucher_date,
            type: r.voucher_type,
            number: r.number,
            financialYearId: r.financial_year_id,
            narration: r.narration,
            debit: r.debit,
            credit: r.credit,
            cumulative: r.cum,
            counterLedgerIds: r.counter_ids,
            counterLedgerCount: r.counter_count,
        })),
    };
}
/** Rows in the range, for the page count when the requested page is past the end. */
export async function countStatementRows(client, companyId, q) {
    const { rows } = await client.query(`SELECT count(*)::text AS n FROM posted_voucher_lines
      WHERE company_id = $1 AND ledger_id = $2 AND voucher_date >= $3::date AND voucher_date <= $4::date`, [companyId, q.ledgerId, q.from, q.to]);
    return Number.parseInt(rows[0]?.n ?? '0', 10);
}
// --------------------------------------------------------------- settings
export async function hasPostedVouchers(client, companyId) {
    const { rows } = await client.query(`SELECT EXISTS (SELECT 1 FROM vouchers WHERE company_id = $1 AND status = 'posted') AS x`, [companyId]);
    return rows[0]?.x === true;
}
export async function listFinancialYears(client, companyId) {
    const { rows } = await client.query(`SELECT id, label, start_date::text AS start_date, end_date::text AS end_date, status
       FROM financial_years WHERE company_id = $1 ORDER BY start_date DESC`, [companyId]);
    return rows.map((r) => ({ id: r.id, label: r.label, startDate: r.start_date, endDate: r.end_date, status: r.status }));
}
/**
 * Σ debit / Σ credit of the posted lines of a SET of ledgers: everything before `from` (the opening movement) and
 * inside [from, to] (the totals). One aggregate in Postgres; the cash and bank ledgers are balance-sheet ledgers, so
 * there is no financial-year restart.
 */
export async function moneyBookSums(client, companyId, q) {
    const { rows } = await client.query(`SELECT COALESCE(sum(debit) FILTER (WHERE voucher_date < $3::date), 0)::text AS bd,
            COALESCE(sum(credit) FILTER (WHERE voucher_date < $3::date), 0)::text AS bc,
            COALESCE(sum(debit) FILTER (WHERE voucher_date >= $3::date AND voucher_date <= $4::date), 0)::text AS rd,
            COALESCE(sum(credit) FILTER (WHERE voucher_date >= $3::date AND voucher_date <= $4::date), 0)::text AS rc
       FROM posted_voucher_lines
      WHERE company_id = $1 AND ledger_id = ANY($2::uuid[]) AND voucher_date <= $4::date`, [companyId, q.ledgerIds, q.from, q.to]);
    const r = rows[0];
    return { beforeDebit: r?.bd ?? '0', beforeCredit: r?.bc ?? '0', rangeDebit: r?.rd ?? '0', rangeCredit: r?.rc ?? '0' };
}
/** One page of the posted lines of a ledger set with a window-function running total (same shape as the statement). */
export async function listMoneyBookRows(client, companyId, q) {
    const { rows } = await client.query(`WITH r AS (
       SELECT l.voucher_id, l.voucher_date, l.voucher_type, l.number, l.line_no, l.ledger_id, l.debit, l.credit,
              COALESCE(l.line_narration, v.narration) AS narration
         FROM posted_voucher_lines l
         JOIN vouchers v ON v.company_id = l.company_id AND v.id = l.voucher_id
        WHERE l.company_id = $1 AND l.ledger_id = ANY($2::uuid[]) AND l.voucher_date >= $3::date AND l.voucher_date <= $4::date
     ), run AS (
       SELECT r.*,
              sum(r.debit - r.credit) OVER (ORDER BY r.voucher_date, r.voucher_id, r.line_no ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS cum,
              count(*) OVER () AS total_rows
         FROM r
     )
     SELECT run.voucher_id, run.voucher_date::text AS voucher_date, run.voucher_type, run.number, run.narration,
            run.debit::text AS debit, run.credit::text AS credit, run.cum::text AS cum, run.total_rows::text AS total_rows,
            ARRAY(SELECT o.ledger_id FROM voucher_lines o
                   WHERE o.company_id = $1 AND o.voucher_id = run.voucher_id AND o.superseded_at IS NULL AND o.ledger_id <> run.ledger_id
                   GROUP BY o.ledger_id ORDER BY sum(o.debit + o.credit) DESC, o.ledger_id LIMIT 3) AS counter_ids,
            (SELECT count(DISTINCT o.ledger_id)::int FROM voucher_lines o
              WHERE o.company_id = $1 AND o.voucher_id = run.voucher_id AND o.superseded_at IS NULL AND o.ledger_id <> run.ledger_id) AS counter_count
       FROM run
      ORDER BY run.voucher_date, run.voucher_id, run.line_no
      LIMIT $5 OFFSET $6`, [companyId, q.ledgerIds, q.from, q.to, q.pageSize, (q.page - 1) * q.pageSize]);
    return {
        total: rows[0] ? Number.parseInt(rows[0].total_rows, 10) : 0,
        rows: rows.map((r) => ({
            voucherId: r.voucher_id,
            date: r.voucher_date,
            type: r.voucher_type,
            number: r.number,
            narration: r.narration,
            debit: r.debit,
            credit: r.credit,
            cumulative: r.cum,
            counterLedgerIds: r.counter_ids,
            counterLedgerCount: r.counter_count,
        })),
    };
}
/** Rows in the range for a ledger set (the page count when the requested page is past the end). */
export async function countMoneyBookRows(client, companyId, q) {
    const { rows } = await client.query(`SELECT count(*)::text AS n FROM posted_voucher_lines
      WHERE company_id = $1 AND ledger_id = ANY($2::uuid[]) AND voucher_date >= $3::date AND voucher_date <= $4::date`, [companyId, q.ledgerIds, q.from, q.to]);
    return Number.parseInt(rows[0]?.n ?? '0', 10);
}
/** Number of posted vouchers of a type in a range (the register footer). */
export async function countPostedVouchers(client, companyId, q) {
    const { rows } = await client.query(`SELECT count(*)::text AS n FROM vouchers
      WHERE company_id = $1 AND status = 'posted' AND voucher_type = $4::voucher_type AND voucher_date >= $2::date AND voucher_date <= $3::date`, [companyId, q.dateFrom, q.dateTo, q.type]);
    return Number.parseInt(rows[0]?.n ?? '0', 10);
}
//# sourceMappingURL=accounting.reports.repository.js.map