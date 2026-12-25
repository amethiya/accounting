import type { PoolClient } from 'pg';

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
export async function listUserNames(client: PoolClient, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const { rows } = await client.query<{ id: string; full_name: string }>(`SELECT id, full_name FROM users WHERE id = ANY($1::uuid[])`, [unique]);
  return new Map(rows.map((r) => [r.id, r.full_name]));
}

// ---------------------------------------------------------------- vouchers

export interface VoucherListRow {
  id: string;
  type: string;
  status: string;
  date: string;
  number: string | null;
  narration: string | null;
  reference: string | null;
  amount: string;
  version: number;
  sourceModule: string;
  sourceType: string | null;
  sourceId: string | null;
  sourceGroupId: string | null;
  reversesVoucherId: string | null;
  reversedByVoucherId: string | null;
  createdBy: string;
  postedAt: string | null;
}

export interface VoucherFilter {
  statuses: string[];
  type?: string | undefined;
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
  ledgerId?: string | undefined;
  /** Already escaped for ILIKE; wrapped in `%` here. */
  searchPattern?: string | undefined;
}

function whereOf(companyId: string, filter: VoucherFilter): { sql: string; params: unknown[] } {
  const params: unknown[] = [companyId];
  const where = ['v.company_id = $1'];
  const add = (sql: string, value: unknown): void => {
    params.push(value);
    where.push(sql.replaceAll('?', `$${params.length}`));
  };
  add('v.status = ANY(?::voucher_status[])', filter.statuses);
  if (filter.type) add('v.voucher_type = ?::voucher_type', filter.type);
  if (filter.dateFrom) add('v.voucher_date >= ?::date', filter.dateFrom);
  if (filter.dateTo) add('v.voucher_date <= ?::date', filter.dateTo);
  if (filter.ledgerId) {
    add(
      `EXISTS (SELECT 1 FROM voucher_lines fl WHERE fl.company_id = v.company_id AND fl.voucher_id = v.id
                  AND fl.superseded_at IS NULL AND fl.ledger_id = ?::uuid)`,
      filter.ledgerId,
    );
  }
  if (filter.searchPattern) {
    add(`(v.number ILIKE ? OR v.narration ILIKE ? OR v.reference ILIKE ?)`, `%${filter.searchPattern}%`);
  }
  return { sql: `WHERE ${where.join(' AND ')}`, params };
}

/** `orderBy` is built by the service from a whitelist, never from client text. */
export async function listVoucherRows(
  client: PoolClient,
  companyId: string,
  filter: VoucherFilter,
  orderBy: string,
  page: number,
  pageSize: number,
): Promise<{ rows: VoucherListRow[]; total: number }> {
  const { sql, params } = whereOf(companyId, filter);
  const count = await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM vouchers v ${sql}`, params);
  const { rows } = await client.query<{
    id: string; voucher_type: string; status: string; voucher_date: string; number: string | null; narration: string | null;
    reference: string | null; amount: string; version: number; source_module: string; source_type: string | null;
    source_id: string | null; source_group_id: string | null; reverses_voucher_id: string | null;
    reversed_by: string | null; created_by: string; posted_at: Date | null;
  }>(
    `SELECT v.id, v.voucher_type, v.status, v.voucher_date::text AS voucher_date, v.number, v.narration, v.reference,
            COALESCE((SELECT sum(l.debit) FROM voucher_lines l
                       WHERE l.company_id = v.company_id AND l.voucher_id = v.id AND l.superseded_at IS NULL), 0)::text AS amount,
            v.version, v.source_module, v.source_type, v.source_id, v.source_group_id, v.reverses_voucher_id,
            (SELECT r.id FROM vouchers r WHERE r.company_id = v.company_id AND r.reverses_voucher_id = v.id AND r.status = 'posted') AS reversed_by,
            v.created_by, v.posted_at
       FROM vouchers v ${sql}
      ORDER BY ${orderBy}
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, (page - 1) * pageSize],
  );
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

export interface LineWithVoucher {
  voucherId: string;
  lineNo: number;
  ledgerId: string;
  debit: string;
  credit: string;
  narration: string | null;
  projectId: string | null;
  costCentreId: string | null;
}

/** Current lines of many vouchers at once (the day book page). */
export async function listCurrentLinesFor(client: PoolClient, companyId: string, voucherIds: string[]): Promise<LineWithVoucher[]> {
  if (voucherIds.length === 0) return [];
  const { rows } = await client.query<{
    voucher_id: string; line_no: number; ledger_id: string; debit: string; credit: string;
    line_narration: string | null; project_id: string | null; cost_centre_id: string | null;
  }>(
    `SELECT voucher_id, line_no, ledger_id, debit::text AS debit, credit::text AS credit, line_narration, project_id, cost_centre_id
       FROM voucher_lines
      WHERE company_id = $1 AND voucher_id = ANY($2::uuid[]) AND superseded_at IS NULL
      ORDER BY voucher_id, line_no`,
    [companyId, voucherIds],
  );
  return rows.map((r) => ({
    voucherId: r.voucher_id, lineNo: r.line_no, ledgerId: r.ledger_id, debit: r.debit, credit: r.credit,
    narration: r.line_narration, projectId: r.project_id, costCentreId: r.cost_centre_id,
  }));
}

/** Σ debit and Σ credit of POSTED lines in a date range (the day book footer). */
export async function postedTotals(
  client: PoolClient,
  companyId: string,
  range: { dateFrom: string; dateTo: string; type?: string | undefined },
): Promise<{ debit: string; credit: string }> {
  const { rows } = await client.query<{ d: string; c: string }>(
    `SELECT COALESCE(sum(debit), 0)::text AS d, COALESCE(sum(credit), 0)::text AS c
       FROM posted_voucher_lines
      WHERE company_id = $1 AND voucher_date >= $2::date AND voucher_date <= $3::date
        AND ($4::voucher_type IS NULL OR voucher_type = $4::voucher_type)`,
    [companyId, range.dateFrom, range.dateTo, range.type ?? null],
  );
  return { debit: rows[0]?.d ?? '0', credit: rows[0]?.c ?? '0' };
}

/**
 * Sales less returns per company: net credits on every ledger under the built-in "Sales Accounts" group (T-5803). A company
 * with nothing there is absent. RLS decides what is readable; the caller names the companies.
 */
export async function salesByCompany(client: PoolClient, companyIds: string[], from: string, to: string): Promise<Map<string, string>> {
  if (companyIds.length === 0) return new Map();
  const { rows } = await client.query<{ company_id: string; sales: string }>(
    `WITH RECURSIVE g AS (
       SELECT id, company_id FROM ledger_groups WHERE company_id = ANY($1::uuid[]) AND system_key = 'sales_accounts'
       UNION ALL
       SELECT c.id, c.company_id FROM ledger_groups c JOIN g ON g.company_id = c.company_id AND c.parent_id = g.id
     )
     SELECT p.company_id, sum(p.credit - p.debit)::text AS sales
       FROM g JOIN ledgers l ON l.company_id = g.company_id AND l.group_id = g.id
       JOIN posted_voucher_lines p ON p.company_id = l.company_id AND p.ledger_id = l.id
      WHERE p.voucher_date BETWEEN $2::date AND $3::date
      GROUP BY p.company_id`,
    [companyIds, from, to],
  );
  return new Map(rows.map((r) => [r.company_id, r.sales]));
}

// ------------------------------------------------------------ balances

export interface LedgerSums {
  /** Σ over every posted line up to `to`. */
  debitAll: string;
  creditAll: string;
  /** Σ over posted lines from `since` up to `to` (income and expense ledgers restart at the FY start). */
  debitSince: string;
  creditSince: string;
}

/**
 * Per-ledger sums of posted lines dated on or before `to` (null = no upper
 * bound), both overall and since `since`. One aggregate in Postgres.
 */
export async function sumByLedger(
  client: PoolClient,
  companyId: string,
  range: { to: string | null; since: string | null; ledgerId?: string | undefined },
): Promise<Map<string, LedgerSums>> {
  const { rows } = await client.query<{ ledger_id: string; da: string; ca: string; ds: string; cs: string }>(
    `SELECT ledger_id,
            sum(debit)::text AS da, sum(credit)::text AS ca,
            COALESCE(sum(debit) FILTER (WHERE $3::date IS NOT NULL AND voucher_date >= $3::date), 0)::text AS ds,
            COALESCE(sum(credit) FILTER (WHERE $3::date IS NOT NULL AND voucher_date >= $3::date), 0)::text AS cs
       FROM posted_voucher_lines
      WHERE company_id = $1 AND ($2::date IS NULL OR voucher_date <= $2::date) AND ($4::uuid IS NULL OR ledger_id = $4::uuid)
      GROUP BY ledger_id`,
    [companyId, range.to, range.since, range.ledgerId ?? null],
  );
  return new Map(rows.map((r) => [r.ledger_id, { debitAll: r.da, creditAll: r.ca, debitSince: r.ds, creditSince: r.cs }]));
}

/** Σ debit and Σ credit per ledger over [from, to] inclusive. */
export async function movementByLedger(
  client: PoolClient,
  companyId: string,
  range: { from: string; to: string; ledgerId?: string | undefined },
): Promise<Map<string, { debit: string; credit: string }>> {
  const { rows } = await client.query<{ ledger_id: string; d: string; c: string }>(
    `SELECT ledger_id, sum(debit)::text AS d, sum(credit)::text AS c
       FROM posted_voucher_lines
      WHERE company_id = $1 AND voucher_date >= $2::date AND voucher_date <= $3::date AND ($4::uuid IS NULL OR ledger_id = $4::uuid)
      GROUP BY ledger_id`,
    [companyId, range.from, range.to, range.ledgerId ?? null],
  );
  return new Map(rows.map((r) => [r.ledger_id, { debit: r.d, credit: r.c }]));
}

/** T-1907: Σ debit and Σ credit per ledger over [from, to] inclusive, for the given ledgers only (one grouped query). */
export interface LedgerMovement {
  ledgerId: string;
  debit: string;
  credit: string;
  /** The part of `debit` that comes from purchase returns. */
  debitNotes: string;
}

export async function movementForLedgers(
  client: PoolClient,
  companyId: string,
  ledgerIds: readonly string[],
  range: { from: string; to: string },
  withoutVoucherIds: readonly string[] = [],
): Promise<LedgerMovement[]> {
  if (ledgerIds.length === 0) return [];
  const { rows } = await client.query<{ ledger_id: string; d: string; c: string; n: string }>(
    `SELECT ledger_id, sum(debit)::text AS d, sum(credit)::text AS c, COALESCE(sum(debit) FILTER (WHERE voucher_type = 'debit_note'), 0)::text AS n
       FROM posted_voucher_lines
      WHERE company_id = $1 AND voucher_date >= $2::date AND voucher_date <= $3::date AND ledger_id = ANY($4::uuid[]) AND voucher_id <> ALL($5::uuid[])
      GROUP BY ledger_id`,
    [companyId, range.from, range.to, ledgerIds, withoutVoucherIds],
  );
  return rows.map((r) => ({ ledgerId: r.ledger_id, debit: r.d, credit: r.c, debitNotes: r.n }));
}

/** M21: Σ debit and Σ credit per ledger and month over [from, to], for one cost centre or (null) every line. */
export async function movementByLedgerAndMonth(
  client: PoolClient,
  companyId: string,
  q: { from: string; to: string; costCentreId: string | null },
): Promise<{ ledgerId: string; month: string; debit: string; credit: string }[]> {
  const { rows } = await client.query<{ ledger_id: string; month: string; d: string; c: string }>(
    `SELECT ledger_id, date_trunc('month', voucher_date)::date::text AS month, sum(debit)::text AS d, sum(credit)::text AS c
       FROM posted_voucher_lines
      WHERE company_id = $1 AND voucher_date >= $2::date AND voucher_date <= $3::date AND ($4::uuid IS NULL OR cost_centre_id = $4::uuid)
      GROUP BY 1, 2`,
    [companyId, q.from, q.to, q.costCentreId],
  );
  return rows.map((r) => ({ ledgerId: r.ledger_id, month: r.month, debit: r.d, credit: r.c }));
}

/** M21: Σ debit and Σ credit per cost centre and ledger over [from, to]; lines without one have a null cost centre. */
export async function movementByCostCentre(
  client: PoolClient,
  companyId: string,
  q: { from: string; to: string },
): Promise<{ costCentreId: string | null; ledgerId: string; debit: string; credit: string }[]> {
  const { rows } = await client.query<{ cost_centre_id: string | null; ledger_id: string; d: string; c: string }>(
    `SELECT cost_centre_id, ledger_id, sum(debit)::text AS d, sum(credit)::text AS c
       FROM posted_voucher_lines
      WHERE company_id = $1 AND voucher_date >= $2::date AND voucher_date <= $3::date
      GROUP BY 1, 2`,
    [companyId, q.from, q.to],
  );
  return rows.map((r) => ({ costCentreId: r.cost_centre_id, ledgerId: r.ledger_id, debit: r.d, credit: r.c }));
}

/**
 * T-1705 D7: every line of every posted, non-voided voucher dated in the range that has at least one line on a flagged
 * (non-cash expense) ledger. Signed, debit positive. The service splits flagged, counter, cash and P&L lines.
 */
export async function nonCashCounterLines(
  client: PoolClient,
  companyId: string,
  range: { from: string; to: string },
  flaggedLedgerIds: string[],
): Promise<{ voucherId: string; ledgerId: string; amount: string }[]> {
  if (flaggedLedgerIds.length === 0) return [];
  const { rows } = await client.query<{ voucher_id: string; ledger_id: string; amount: string }>(
    `SELECT voucher_id, ledger_id, (debit - credit)::text AS amount
       FROM posted_voucher_lines
      WHERE company_id = $1 AND voucher_date >= $2::date AND voucher_date <= $3::date
        AND voucher_id IN (
          SELECT voucher_id FROM posted_voucher_lines
           WHERE company_id = $1 AND voucher_date >= $2::date AND voucher_date <= $3::date AND ledger_id = ANY($4::uuid[]))`,
    [companyId, range.from, range.to, flaggedLedgerIds],
  );
  return rows.map((r) => ({ voucherId: r.voucher_id, ledgerId: r.ledger_id, amount: r.amount }));
}

// ------------------------------------------------------------- statement

export interface StatementDbRow {
  voucherId: string;
  date: string;
  type: string;
  number: string | null;
  financialYearId: string;
  narration: string | null;
  debit: string;
  credit: string;
  /** Running Σ(debit - credit) from the start of the range (restarting per FY for income and expense). */
  cumulative: string;
  counterLedgerIds: string[];
  counterLedgerCount: number;
}

/**
 * One page of a ledger's posted lines with a window-function running total
 * (T-0802 D8). `restartPerFy` partitions the window by financial year for
 * income and expense ledgers.
 */
export async function listStatementRows(
  client: PoolClient,
  companyId: string,
  q: { ledgerId: string; from: string; to: string; restartPerFy: boolean; page: number; pageSize: number },
): Promise<{ rows: StatementDbRow[]; total: number }> {
  const { rows } = await client.query<{
    voucher_id: string; voucher_date: string; voucher_type: string; number: string | null; financial_year_id: string;
    narration: string | null; debit: string; credit: string; cum: string; counter_ids: string[]; counter_count: number; total_rows: string;
  }>(
    `WITH r AS (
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
      LIMIT $6 OFFSET $7`,
    [companyId, q.ledgerId, q.from, q.to, q.restartPerFy, q.pageSize, (q.page - 1) * q.pageSize],
  );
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
export async function countStatementRows(client: PoolClient, companyId: string, q: { ledgerId: string; from: string; to: string }): Promise<number> {
  const { rows } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM posted_voucher_lines
      WHERE company_id = $1 AND ledger_id = $2 AND voucher_date >= $3::date AND voucher_date <= $4::date`,
    [companyId, q.ledgerId, q.from, q.to],
  );
  return Number.parseInt(rows[0]?.n ?? '0', 10);
}

// --------------------------------------------------------------- settings

export async function hasPostedVouchers(client: PoolClient, companyId: string): Promise<boolean> {
  const { rows } = await client.query<{ x: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM vouchers WHERE company_id = $1 AND status = 'posted') AS x`,
    [companyId],
  );
  return rows[0]?.x === true;
}

export interface FinancialYearRow {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  status: 'open' | 'closed';
  /** T-2001 D9: the live closing, null while the year is open. */
  closing: { closedAt: string; closedByName: string; transferVoucherId: string | null; transferVoucherNumber: string | null } | null;
}

export async function listFinancialYears(client: PoolClient, companyId: string): Promise<FinancialYearRow[]> {
  const { rows } = await client.query<{
    id: string; label: string; start_date: string; end_date: string; status: 'open' | 'closed';
    closed_at: Date | null; closed_by_name: string | null; voucher_id: string | null; voucher_number: string | null;
  }>(
    `SELECT f.id, f.label, f.start_date::text AS start_date, f.end_date::text AS end_date, f.status,
            c.closed_at, u.full_name AS closed_by_name, c.transfer_voucher_id AS voucher_id, v.number AS voucher_number
       FROM financial_years f
       LEFT JOIN financial_year_closings c ON c.company_id = f.company_id AND c.financial_year_id = f.id AND c.status = 'closed'
       LEFT JOIN users u ON u.id = c.closed_by
       LEFT JOIN vouchers v ON v.company_id = c.company_id AND v.id = c.transfer_voucher_id
      WHERE f.company_id = $1 ORDER BY f.start_date DESC`,
    [companyId],
  );
  return rows.map((r) => ({
    id: r.id, label: r.label, startDate: r.start_date, endDate: r.end_date, status: r.status,
    closing: r.closed_at
      ? { closedAt: r.closed_at.toISOString(), closedByName: r.closed_by_name ?? '', transferVoucherId: r.voucher_id, transferVoucherNumber: r.voucher_number }
      : null,
  }));
}

/** T-2002: net (debit - credit) per ledger of the year-end transfer journals in the range. They move no cash, so the cash flow leaves them out. */
export async function yearEndTransferByLedger(client: PoolClient, companyId: string, range: { from: string; to: string }): Promise<Map<string, string>> {
  const { rows } = await client.query<{ ledger_id: string; net: string }>(
    `SELECT l.ledger_id, sum(l.debit - l.credit)::text AS net
       FROM vouchers v JOIN voucher_lines l ON l.company_id = v.company_id AND l.voucher_id = v.id AND l.superseded_at IS NULL
      WHERE v.company_id = $1 AND v.status = 'posted' AND v.source_type = 'year_end_close' AND v.voucher_date BETWEEN $2::date AND $3::date
      GROUP BY l.ledger_id`,
    [companyId, range.from, range.to],
  );
  return new Map(rows.map((r) => [r.ledger_id, r.net]));
}

// ------------------------------------------------- T-1703: cash and bank books

export interface MoneyBookSums {
  beforeDebit: string;
  beforeCredit: string;
  rangeDebit: string;
  rangeCredit: string;
}

/**
 * Σ debit / Σ credit of the posted lines of a SET of ledgers: everything before `from` (the opening movement) and
 * inside [from, to] (the totals). One aggregate in Postgres; the cash and bank ledgers are balance-sheet ledgers, so
 * there is no financial-year restart.
 */
export async function moneyBookSums(
  client: PoolClient,
  companyId: string,
  q: { ledgerIds: string[]; from: string; to: string },
): Promise<MoneyBookSums> {
  const { rows } = await client.query<{ bd: string; bc: string; rd: string; rc: string }>(
    `SELECT COALESCE(sum(debit) FILTER (WHERE voucher_date < $3::date), 0)::text AS bd,
            COALESCE(sum(credit) FILTER (WHERE voucher_date < $3::date), 0)::text AS bc,
            COALESCE(sum(debit) FILTER (WHERE voucher_date >= $3::date AND voucher_date <= $4::date), 0)::text AS rd,
            COALESCE(sum(credit) FILTER (WHERE voucher_date >= $3::date AND voucher_date <= $4::date), 0)::text AS rc
       FROM posted_voucher_lines
      WHERE company_id = $1 AND ledger_id = ANY($2::uuid[]) AND voucher_date <= $4::date`,
    [companyId, q.ledgerIds, q.from, q.to],
  );
  const r = rows[0];
  return { beforeDebit: r?.bd ?? '0', beforeCredit: r?.bc ?? '0', rangeDebit: r?.rd ?? '0', rangeCredit: r?.rc ?? '0' };
}

/**
 * T-2731: money in and out of these ledgers per month. Each voucher counts once by its net effect on all of them, so moving
 * money between the company's own cash and bank accounts is neither in nor out.
 */
export async function moneyInOutByMonth(
  client: PoolClient,
  companyId: string,
  q: { ledgerIds: string[]; from: string; to: string },
): Promise<{ month: string; moneyIn: string; moneyOut: string }[]> {
  const { rows } = await client.query<{ month: string; money_in: string; money_out: string }>(
    `SELECT to_char(voucher_date, 'YYYY-MM') AS month,
            COALESCE(sum(net) FILTER (WHERE net > 0), 0)::text AS money_in,
            COALESCE(-sum(net) FILTER (WHERE net < 0), 0)::text AS money_out
       FROM (SELECT voucher_id, voucher_date, sum(debit - credit) AS net
               FROM posted_voucher_lines
              WHERE company_id = $1 AND ledger_id = ANY($2::uuid[]) AND voucher_date BETWEEN $3::date AND $4::date
              GROUP BY 1, 2) v
      GROUP BY 1`,
    [companyId, q.ledgerIds, q.from, q.to],
  );
  return rows.map((r) => ({ month: r.month, moneyIn: r.money_in, moneyOut: r.money_out }));
}

export interface MoneyBookDbRow {
  voucherId: string;
  date: string;
  type: string;
  number: string | null;
  narration: string | null;
  debit: string;
  credit: string;
  /** Running Σ(debit - credit) from the start of the range over the whole ledger set. */
  cumulative: string;
  counterLedgerIds: string[];
  counterLedgerCount: number;
}

/** One page of the posted lines of a ledger set with a window-function running total (same shape as the statement). */
export async function listMoneyBookRows(
  client: PoolClient,
  companyId: string,
  q: { ledgerIds: string[]; from: string; to: string; page: number; pageSize: number },
): Promise<{ rows: MoneyBookDbRow[]; total: number }> {
  const { rows } = await client.query<{
    voucher_id: string; voucher_date: string; voucher_type: string; number: string | null; narration: string | null;
    debit: string; credit: string; cum: string; counter_ids: string[]; counter_count: number; total_rows: string;
  }>(
    `WITH r AS (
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
      LIMIT $5 OFFSET $6`,
    [companyId, q.ledgerIds, q.from, q.to, q.pageSize, (q.page - 1) * q.pageSize],
  );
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
export async function countMoneyBookRows(client: PoolClient, companyId: string, q: { ledgerIds: string[]; from: string; to: string }): Promise<number> {
  const { rows } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM posted_voucher_lines
      WHERE company_id = $1 AND ledger_id = ANY($2::uuid[]) AND voucher_date >= $3::date AND voucher_date <= $4::date`,
    [companyId, q.ledgerIds, q.from, q.to],
  );
  return Number.parseInt(rows[0]?.n ?? '0', 10);
}

/** Number of posted vouchers of a type in a range (the register footer). */
export async function countPostedVouchers(client: PoolClient, companyId: string, q: { dateFrom: string; dateTo: string; type: string }): Promise<number> {
  const { rows } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM vouchers
      WHERE company_id = $1 AND status = 'posted' AND voucher_type = $4::voucher_type AND voucher_date >= $2::date AND voucher_date <= $3::date`,
    [companyId, q.dateFrom, q.dateTo, q.type],
  );
  return Number.parseInt(rows[0]?.n ?? '0', 10);
}

/** T-2005: how many posted lines the range holds, over every ledger. */
export async function countPostedLines(client: PoolClient, companyId: string, range: { from: string; to: string }): Promise<number> {
  const { rows } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM posted_voucher_lines WHERE company_id = $1 AND voucher_date BETWEEN $2::date AND $3::date`,
    [companyId, range.from, range.to],
  );
  return Number.parseInt(rows[0]?.n ?? '0', 10);
}

/** T-2005: every posted line of the range per ledger, in the ledger statement's order. The caller has checked the count. */
export async function listPostedLinesByLedger(
  client: PoolClient,
  companyId: string,
  range: { from: string; to: string },
): Promise<Map<string, { date: string; number: string | null; type: string; narration: string | null; debit: string; credit: string }[]>> {
  const { rows } = await client.query<{ ledger_id: string; date: string; number: string | null; type: string; narration: string | null; debit: string; credit: string }>(
    `SELECT l.ledger_id, l.voucher_date::text AS date, l.number, l.voucher_type AS type, COALESCE(l.line_narration, v.narration) AS narration,
            l.debit::text AS debit, l.credit::text AS credit
       FROM posted_voucher_lines l JOIN vouchers v ON v.company_id = l.company_id AND v.id = l.voucher_id
      WHERE l.company_id = $1 AND l.voucher_date BETWEEN $2::date AND $3::date
      ORDER BY l.ledger_id, l.voucher_date, l.voucher_id, l.line_no`,
    [companyId, range.from, range.to],
  );
  const out = new Map<string, { date: string; number: string | null; type: string; narration: string | null; debit: string; credit: string }[]>();
  for (const { ledger_id: id, ...entry } of rows) {
    const list = out.get(id);
    if (list) list.push(entry);
    else out.set(id, [entry]);
  }
  return out;
}

// ------------------------------------------------- T-5801: balance sheet in the CA format

export interface MovementWithContraRow {
  ledgerId: string;
  debit: string;
  credit: string;
  sourceType: string | null;
  contraLedgerIds: string[];
}

/** Every posted line of some ledgers in a range, with the ledgers on the other side of its voucher. */
export async function listMovementsWithContra(
  client: PoolClient,
  companyId: string,
  q: { from: string; to: string; ledgerIds: string[] },
): Promise<MovementWithContraRow[]> {
  const { rows } = await client.query<{ ledger_id: string; debit: string; credit: string; source_type: string | null; contra: string[] }>(
    `SELECT p.ledger_id, p.debit::text, p.credit::text, v.source_type,
            ARRAY(SELECT DISTINCT o.ledger_id FROM posted_voucher_lines o
                   WHERE o.company_id = p.company_id AND o.voucher_id = p.voucher_id
                     AND (CASE WHEN p.debit > 0 THEN o.credit ELSE o.debit END) > 0)::text[] AS contra
       FROM posted_voucher_lines p JOIN vouchers v ON v.company_id = p.company_id AND v.id = p.voucher_id
      WHERE p.company_id = $1 AND p.ledger_id = ANY($4::uuid[]) AND p.voucher_date BETWEEN $2::date AND $3::date
      ORDER BY p.voucher_date, p.voucher_id, p.line_no`,
    [companyId, q.from, q.to, q.ledgerIds],
  );
  return rows.map((r) => ({ ledgerId: r.ledger_id, debit: r.debit, credit: r.credit, sourceType: r.source_type, contraLedgerIds: r.contra }));
}
