import type { Paginated, VoucherStatus, VoucherType } from '@books/shared';
import type { PoolClient } from 'pg';

import { financialYearOf, type NormalisedLine } from './accounting.rules.js';
import type { AccountingSettings, FinancialYear, ListVouchersQuery, VoucherSnapshot } from './accounting.types.js';

/**
 * Raw, parameterised SQL for the accounting tables (T-0801). Business rules
 * live in the service; this file only reads and writes. Every statement carries
 * an explicit `company_id` (HANDOFF §9.8) on top of forced RLS. Dates are cast
 * to text in SQL so a `date` is never turned into a JS Date (timezone drift);
 * NUMERIC is read as text (HANDOFF §9.7).
 */

// ---------------------------------------------------------------- vouchers

export interface VoucherRow {
  id: string;
  companyId: string;
  financialYearId: string;
  type: VoucherType;
  status: VoucherStatus;
  date: string;
  number: string | null;
  numberSeq: string | null;
  seriesKey: string | null;
  narration: string | null;
  reference: string | null;
  referenceDate: string | null;
  version: number;
  sourceModule: string;
  sourceType: string | null;
  sourceId: string | null;
  sourceGroupId: string | null;
  reversesVoucherId: string | null;
  idempotencyHash: string | null;
  createdBy: string;
  createdAt: string;
  postedBy: string | null;
  postedAt: string | null;
  approvedBy: string | null;
  voidedBy: string | null;
  voidedAt: string | null;
  voidReason: string | null;
}

interface VoucherDbRow {
  id: string;
  company_id: string;
  financial_year_id: string;
  voucher_type: VoucherType;
  status: VoucherStatus;
  voucher_date: string;
  number: string | null;
  number_seq: string | null;
  series_key: string | null;
  narration: string | null;
  reference: string | null;
  reference_date: string | null;
  version: number;
  source_module: string;
  source_type: string | null;
  source_id: string | null;
  source_group_id: string | null;
  reverses_voucher_id: string | null;
  idempotency_hash: string | null;
  created_by: string;
  created_at: Date;
  posted_by: string | null;
  posted_at: Date | null;
  approved_by: string | null;
  voided_by: string | null;
  voided_at: Date | null;
  void_reason: string | null;
}

const VOUCHER_COLUMNS = `id, company_id, financial_year_id, voucher_type, status, voucher_date::text AS voucher_date, number,
  number_seq::text AS number_seq, series_key, narration, reference, reference_date::text AS reference_date, version,
  source_module, source_type, source_id, source_group_id, reverses_voucher_id, idempotency_hash, created_by, created_at,
  posted_by, posted_at, approved_by, voided_by, voided_at, void_reason`;

function mapVoucher(row: VoucherDbRow): VoucherRow {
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

export async function findVoucher(client: PoolClient, companyId: string, id: string, forUpdate = false): Promise<VoucherRow | null> {
  const { rows } = await client.query<VoucherDbRow>(
    `SELECT ${VOUCHER_COLUMNS} FROM vouchers WHERE company_id = $1 AND id = $2${forUpdate ? ' FOR UPDATE' : ''}`,
    [companyId, id],
  );
  return rows[0] ? mapVoucher(rows[0]) : null;
}

export async function findVoucherByIdempotencyKey(client: PoolClient, companyId: string, key: string): Promise<VoucherRow | null> {
  const { rows } = await client.query<VoucherDbRow>(
    `SELECT ${VOUCHER_COLUMNS} FROM vouchers WHERE company_id = $1 AND idempotency_key = $2`,
    [companyId, key],
  );
  return rows[0] ? mapVoucher(rows[0]) : null;
}

export async function findPostedBySource(client: PoolClient, companyId: string, sourceType: string, sourceId: string): Promise<VoucherRow | null> {
  const { rows } = await client.query<VoucherDbRow>(
    `SELECT ${VOUCHER_COLUMNS} FROM vouchers WHERE company_id = $1 AND source_type = $2 AND source_id = $3 AND status = 'posted'`,
    [companyId, sourceType, sourceId],
  );
  return rows[0] ? mapVoucher(rows[0]) : null;
}

export async function findLiveReversal(client: PoolClient, companyId: string, voucherId: string): Promise<VoucherRow | null> {
  const { rows } = await client.query<VoucherDbRow>(
    `SELECT ${VOUCHER_COLUMNS} FROM vouchers WHERE company_id = $1 AND reverses_voucher_id = $2 AND status = 'posted'`,
    [companyId, voucherId],
  );
  return rows[0] ? mapVoucher(rows[0]) : null;
}

export interface InsertVoucherInput {
  companyId: string;
  financialYearId: string;
  type: VoucherType;
  status: 'draft' | 'posted';
  date: string;
  number: string | null;
  numberSeq: number | null;
  seriesKey: string | null;
  narration: string | null;
  reference: string | null;
  referenceDate: string | null;
  sourceModule: string;
  sourceType: string | null;
  sourceId: string | null;
  sourceGroupId: string | null;
  reversesVoucherId: string | null;
  idempotencyKey: string | null;
  idempotencyHash: string | null;
  createdBy: string;
  postedBy: string | null;
  approvedBy: string | null;
}

export async function insertVoucher(client: PoolClient, input: InsertVoucherInput): Promise<VoucherRow> {
  const posted = input.status === 'posted';
  const { rows } = await client.query<VoucherDbRow>(
    `INSERT INTO vouchers (company_id, financial_year_id, voucher_type, status, voucher_date, number, number_seq, series_key,
        narration, reference, reference_date, source_module, source_type, source_id, source_group_id, reverses_voucher_id,
        idempotency_key, idempotency_hash, created_by, updated_by, posted_by, posted_at, approved_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$19,$20, ${posted ? 'now()' : 'NULL'}, $21)
     RETURNING ${VOUCHER_COLUMNS}`,
    [
      input.companyId, input.financialYearId, input.type, input.status, input.date, input.number, input.numberSeq, input.seriesKey,
      input.narration, input.reference, input.referenceDate, input.sourceModule, input.sourceType, input.sourceId, input.sourceGroupId,
      input.reversesVoucherId, input.idempotencyKey, input.idempotencyHash, input.createdBy, input.postedBy, input.approvedBy,
    ],
  );
  return mapVoucher(rows[0]!);
}

export interface UpdateHeaderInput {
  type?: VoucherType;
  financialYearId?: string;
  date: string;
  narration: string | null;
  reference: string | null;
  referenceDate: string | null;
  updatedBy: string;
}

/** Edits a draft or posted voucher's header and bumps its version. */
export async function updateVoucherHeader(client: PoolClient, companyId: string, id: string, patch: UpdateHeaderInput): Promise<VoucherRow> {
  const { rows } = await client.query<VoucherDbRow>(
    `UPDATE vouchers SET
        voucher_type = COALESCE($3::voucher_type, voucher_type),
        financial_year_id = COALESCE($4::uuid, financial_year_id),
        voucher_date = $5, narration = $6, reference = $7, reference_date = $8,
        version = version + 1, updated_by = $9, updated_at = now()
      WHERE company_id = $1 AND id = $2
      RETURNING ${VOUCHER_COLUMNS}`,
    [companyId, id, patch.type ?? null, patch.financialYearId ?? null, patch.date, patch.narration, patch.reference, patch.referenceDate, patch.updatedBy],
  );
  return mapVoucher(rows[0]!);
}

export interface PostDraftInput {
  number: string;
  numberSeq: number;
  seriesKey: string;
  postedBy: string;
  approvedBy: string | null;
}

export async function markDraftPosted(client: PoolClient, companyId: string, id: string, input: PostDraftInput): Promise<VoucherRow> {
  const { rows } = await client.query<VoucherDbRow>(
    `UPDATE vouchers SET status = 'posted', number = $3, number_seq = $4, series_key = $5, posted_by = $6, posted_at = now(),
        approved_by = $7, version = version + 1, updated_by = $6, updated_at = now()
      WHERE company_id = $1 AND id = $2
      RETURNING ${VOUCHER_COLUMNS}`,
    [companyId, id, input.number, input.numberSeq, input.seriesKey, input.postedBy, input.approvedBy],
  );
  return mapVoucher(rows[0]!);
}

export async function markDiscarded(client: PoolClient, companyId: string, id: string, userId: string): Promise<VoucherRow> {
  const { rows } = await client.query<VoucherDbRow>(
    `UPDATE vouchers SET status = 'discarded', version = version + 1, updated_by = $3, updated_at = now()
      WHERE company_id = $1 AND id = $2 RETURNING ${VOUCHER_COLUMNS}`,
    [companyId, id, userId],
  );
  return mapVoucher(rows[0]!);
}

export async function markVoided(client: PoolClient, companyId: string, id: string, userId: string, reason: string): Promise<VoucherRow> {
  const { rows } = await client.query<VoucherDbRow>(
    `UPDATE vouchers SET status = 'voided', voided_by = $3, voided_at = now(), void_reason = $4,
        version = version + 1, updated_by = $3, updated_at = now()
      WHERE company_id = $1 AND id = $2 RETURNING ${VOUCHER_COLUMNS}`,
    [companyId, id, userId, reason],
  );
  return mapVoucher(rows[0]!);
}

// ------------------------------------------------------------------- lines

export interface LineRow {
  id: string;
  lineNo: number;
  ledgerId: string;
  debit: string;
  credit: string;
  narration: string | null;
  projectId: string | null;
  costCentreId: string | null;
}

export async function listCurrentLines(client: PoolClient, companyId: string, voucherId: string): Promise<LineRow[]> {
  const { rows } = await client.query<{
    id: string; line_no: number; ledger_id: string; debit: string; credit: string;
    line_narration: string | null; project_id: string | null; cost_centre_id: string | null;
  }>(
    `SELECT id, line_no, ledger_id, debit::text AS debit, credit::text AS credit, line_narration, project_id, cost_centre_id
       FROM voucher_lines WHERE company_id = $1 AND voucher_id = $2 AND superseded_at IS NULL ORDER BY line_no`,
    [companyId, voucherId],
  );
  return rows.map((r) => ({
    id: r.id, lineNo: r.line_no, ledgerId: r.ledger_id, debit: r.debit, credit: r.credit,
    narration: r.line_narration, projectId: r.project_id, costCentreId: r.cost_centre_id,
  }));
}

export async function insertLines(
  client: PoolClient,
  companyId: string,
  voucherId: string,
  voucherVersion: number,
  lines: NormalisedLine[],
): Promise<void> {
  // One statement for all lines; amounts are bound as decimal strings.
  await client.query(
    `INSERT INTO voucher_lines (company_id, voucher_id, voucher_version, line_no, ledger_id, debit, credit, line_narration, project_id, cost_centre_id)
     SELECT $1::uuid, $2::uuid, $3::int, t.line_no, t.ledger_id, t.debit, t.credit, t.narration, t.project_id, t.cost_centre_id
       FROM unnest($4::int[], $5::uuid[], $6::numeric[], $7::numeric[], $8::text[], $9::uuid[], $10::uuid[])
         AS t(line_no, ledger_id, debit, credit, narration, project_id, cost_centre_id)
      ORDER BY t.line_no`,
    [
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
    ],
  );
}

/** D2: lines are never updated or deleted, only superseded. */
export async function supersedeCurrentLines(client: PoolClient, companyId: string, voucherId: string): Promise<void> {
  await client.query(
    `UPDATE voucher_lines SET superseded_at = now() WHERE company_id = $1 AND voucher_id = $2 AND superseded_at IS NULL`,
    [companyId, voucherId],
  );
}

// ---------------------------------------------------------------- versions

export async function insertVersion(
  client: PoolClient,
  input: { companyId: string; voucherId: string; version: number; event: 'posted' | 'edited' | 'voided' | 'reversed'; snapshot: VoucherSnapshot; reason: string | null; actorId: string },
): Promise<void> {
  await client.query(
    `INSERT INTO voucher_versions (company_id, voucher_id, version, event, snapshot, reason, actor_id)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)`,
    [input.companyId, input.voucherId, input.version, input.event, JSON.stringify(input.snapshot), input.reason, input.actorId],
  );
}

export interface VersionRow {
  id: string;
  voucherId: string;
  version: number;
  event: 'posted' | 'edited' | 'voided' | 'reversed';
  snapshot: VoucherSnapshot;
  reason: string | null;
  actorId: string;
  createdAt: string;
}

export async function listVersions(client: PoolClient, companyId: string, voucherId: string): Promise<VersionRow[]> {
  const { rows } = await client.query<{
    id: string; voucher_id: string; version: number; event: VersionRow['event']; snapshot: VoucherSnapshot;
    reason: string | null; actor_id: string; created_at: Date;
  }>(
    `SELECT id, voucher_id, version, event, snapshot, reason, actor_id, created_at
       FROM voucher_versions WHERE company_id = $1 AND voucher_id = $2 ORDER BY created_at, version`,
    [companyId, voucherId],
  );
  return rows.map((r) => ({
    id: r.id, voucherId: r.voucher_id, version: r.version, event: r.event, snapshot: r.snapshot,
    reason: r.reason, actorId: r.actor_id, createdAt: r.created_at.toISOString(),
  }));
}

// ------------------------------------------------------------------- lists

export interface VoucherListRow {
  id: string;
  type: VoucherType;
  status: VoucherStatus;
  date: string;
  number: string | null;
  narration: string | null;
  reference: string | null;
  total: string;
  version: number;
  sourceModule: string;
  sourceType: string | null;
  financialYearId: string;
  createdAt: string;
  postedAt: string | null;
}

const LIST_SORT: Record<string, string> = { date: 'v.voucher_date', number: 'v.number', createdAt: 'v.created_at' };

export async function listVouchers(client: PoolClient, companyId: string, query: ListVouchersQuery): Promise<Paginated<VoucherListRow>> {
  const params: unknown[] = [companyId];
  const where = ['v.company_id = $1'];
  const add = (sql: string, value: unknown): void => {
    params.push(value);
    where.push(sql.replace('?', `$${params.length}`));
  };
  if (query.status) add('v.status = ?', query.status);
  if (query.type) add('v.voucher_type = ?', query.type);
  if (query.dateFrom) add('v.voucher_date >= ?', query.dateFrom);
  if (query.dateTo) add('v.voucher_date <= ?', query.dateTo);
  if (query.search) {
    params.push(`%${query.search}%`);
    where.push(`(v.number ILIKE $${params.length} OR v.narration ILIKE $${params.length} OR v.reference ILIKE $${params.length})`);
  }
  let orderBy = 'v.voucher_date DESC, v.created_at DESC';
  if (query.sort) {
    const [field, dir] = query.sort.split(':');
    const column = field ? LIST_SORT[field] : undefined;
    if (column && (dir === 'asc' || dir === 'desc')) orderBy = `${column} ${dir}, v.id ASC`;
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const total = await client.query<{ count: string }>(`SELECT count(*)::text AS count FROM vouchers v ${whereSql}`, params);
  const { rows } = await client.query<{
    id: string; voucher_type: VoucherType; status: VoucherStatus; voucher_date: string; number: string | null;
    narration: string | null; reference: string | null; total: string; version: number; source_module: string;
    source_type: string | null; financial_year_id: string; created_at: Date; posted_at: Date | null;
  }>(
    `SELECT v.id, v.voucher_type, v.status, v.voucher_date::text AS voucher_date, v.number, v.narration, v.reference,
            COALESCE((SELECT sum(l.debit) FROM voucher_lines l WHERE l.company_id = v.company_id AND l.voucher_id = v.id AND l.superseded_at IS NULL), 0)::text AS total,
            v.version, v.source_module, v.source_type, v.financial_year_id, v.created_at, v.posted_at
       FROM vouchers v ${whereSql}
      ORDER BY ${orderBy}
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, query.pageSize, (query.page - 1) * query.pageSize],
  );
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
export async function getFyStartMonth(client: PoolClient, companyId: string): Promise<number> {
  const { rows } = await client.query<{ m: number }>(`SELECT financial_year_start_month::int AS m FROM companies WHERE id = $1`, [companyId]);
  if (!rows[0]) throw new Error('getFyStartMonth: company not visible in this session.');
  return rows[0].m;
}

/** Today in the books' timezone (India), as YYYY-MM-DD. */
export async function today(client: PoolClient): Promise<string> {
  const { rows } = await client.query<{ d: string }>(`SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date)::text AS d`);
  return rows[0]!.d;
}

export async function findSettings(client: PoolClient, companyId: string, forUpdate = false): Promise<AccountingSettings | null> {
  const { rows } = await client.query<AccountingSettings>(
    `SELECT s.books_start_date::text AS "booksStartDate", s.locked_through::text AS "periodLock", a.through_date::text AS "auditedThrough",
            GREATEST(s.locked_through, a.through_date)::text AS "lockedThrough"
       FROM accounting_settings s LEFT JOIN audit_locks a ON a.company_id = s.company_id AND a.kind = 'date' AND a.released_at IS NULL
      WHERE s.company_id = $1${forUpdate ? ' FOR UPDATE OF s' : ''}`,
    [companyId],
  );
  return rows[0] ?? null;
}

/** T-6506: whether the auditor closed this posted voucher: by its date, by one of its ledgers, or by itself. */
export async function isAudited(client: PoolClient, companyId: string, voucherId: string): Promise<boolean> {
  const { rows } = await client.query<{ audited: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM vouchers v JOIN audit_locks a ON a.company_id = v.company_id AND a.released_at IS NULL
        WHERE v.company_id = $1 AND v.id = $2 AND v.status = 'posted'
          AND (a.voucher_id = v.id OR (a.kind = 'date' AND v.voucher_date <= a.through_date)
               OR (a.kind = 'ledger' AND v.voucher_date <= a.through_date
                   AND EXISTS (SELECT 1 FROM voucher_lines l WHERE l.company_id = v.company_id AND l.voucher_id = v.id AND l.superseded_at IS NULL AND l.ledger_id = a.ledger_id)))) AS audited`,
    [companyId, voucherId],
  );
  return rows[0]!.audited;
}

export async function insertSettingsIfAbsent(client: PoolClient, companyId: string, booksStartDate: string): Promise<void> {
  await client.query(
    `INSERT INTO accounting_settings (company_id, books_start_date) VALUES ($1, $2) ON CONFLICT (company_id) DO NOTHING`,
    [companyId, booksStartDate],
  );
}

export async function updateBooksStart(client: PoolClient, companyId: string, date: string, userId: string): Promise<void> {
  await client.query(
    `UPDATE accounting_settings SET books_start_date = $2, updated_at = now(), updated_by = $3 WHERE company_id = $1`,
    [companyId, date, userId],
  );
}

export async function updateLockedThrough(client: PoolClient, companyId: string, date: string | null, userId: string): Promise<void> {
  await client.query(
    `UPDATE accounting_settings SET locked_through = $2, updated_at = now(), updated_by = $3 WHERE company_id = $1`,
    [companyId, date, userId],
  );
}

const FY_COLUMNS = `id, start_date::text AS start_date, end_date::text AS end_date, label, status`;

function mapFy(row: { id: string; start_date: string; end_date: string; label: string; status: 'open' | 'closed' }, token: string): FinancialYear {
  return { id: row.id, startDate: row.start_date, endDate: row.end_date, label: row.label, token, status: row.status };
}

/**
 * Inserts the FY if absent (concurrent callers are safe) and returns it. FOR KEY SHARE makes a dated write wait for a
 * year-end close in progress (T-2002) and then see the closed year; it does not make writers wait for each other.
 */
export async function ensureFinancialYearRow(
  client: PoolClient,
  companyId: string,
  fy: { startDate: string; endDate: string; label: string; token: string },
): Promise<FinancialYear> {
  await client.query(
    `INSERT INTO financial_years (company_id, start_date, end_date, label) VALUES ($1, $2, $3, $4)
     ON CONFLICT (company_id, start_date) DO NOTHING`,
    [companyId, fy.startDate, fy.endDate, fy.label],
  );
  const { rows } = await client.query<{ id: string; start_date: string; end_date: string; label: string; status: 'open' | 'closed' }>(
    `SELECT ${FY_COLUMNS} FROM financial_years WHERE company_id = $1 AND start_date = $2 FOR KEY SHARE`,
    [companyId, fy.startDate],
  );
  return mapFy(rows[0]!, fy.token);
}

export async function findFinancialYearById(client: PoolClient, companyId: string, id: string, token: string): Promise<FinancialYear | null> {
  const { rows } = await client.query<{ id: string; start_date: string; end_date: string; label: string; status: 'open' | 'closed' }>(
    `SELECT ${FY_COLUMNS} FROM financial_years WHERE company_id = $1 AND id = $2`,
    [companyId, id],
  );
  return rows[0] ? mapFy(rows[0], token) : null;
}

/** T-1202: every financial-year row of the company, oldest first. */
export async function listFinancialYears(client: PoolClient, companyId: string, startMonth: number): Promise<FinancialYear[]> {
  const { rows } = await client.query<{ id: string; start_date: string; end_date: string; label: string; status: 'open' | 'closed' }>(
    `SELECT ${FY_COLUMNS} FROM financial_years WHERE company_id = $1 ORDER BY start_date`,
    [companyId],
  );
  return rows.map((r) => mapFy(r, financialYearOf(r.start_date, startMonth).token));
}

/** Read-only lookup for the dry run (`validateVoucher` writes nothing). */
export async function findFinancialYearByStart(
  client: PoolClient,
  companyId: string,
  fy: { startDate: string; token: string },
): Promise<FinancialYear | null> {
  const { rows } = await client.query<{ id: string; start_date: string; end_date: string; label: string; status: 'open' | 'closed' }>(
    `SELECT ${FY_COLUMNS} FROM financial_years WHERE company_id = $1 AND start_date = $2`,
    [companyId, fy.startDate],
  );
  return rows[0] ? mapFy(rows[0], fy.token) : null;
}

/**
 * D3: fire the deferred balance triggers now, inside the service call, so an
 * unbalanced voucher is a typed error and not a COMMIT failure; then defer
 * them again so a second voucher in the same transaction is not tripped by
 * its own first line.
 */
export async function checkBalanceNow(client: PoolClient): Promise<void> {
  await client.query('SET CONSTRAINTS accounting_balance_lines, accounting_balance_vouchers IMMEDIATE');
  await client.query('SET CONSTRAINTS accounting_balance_lines, accounting_balance_vouchers DEFERRED');
}

export interface VoucherRef {
  id: string;
  type: VoucherRow['type'];
  status: VoucherRow['status'];
  number: string | null;
  version: number;
}

/** The few fields another module shows next to its own row (T-0803). Missing ids are absent. */
export async function findVoucherRefs(client: PoolClient, companyId: string, ids: string[]): Promise<VoucherRef[]> {
  if (ids.length === 0) return [];
  const { rows } = await client.query<VoucherRef>(
    `SELECT id, voucher_type AS type, status, number, version FROM vouchers WHERE company_id = $1 AND id = ANY($2::uuid[])`,
    [companyId, ids],
  );
  return rows;
}

// ------------------------------------------------------- ledger defaults (T-1301 D7)

/** `key -> ledger id` for the requested keys that are already provisioned. */
export async function getLedgerDefaults(client: PoolClient, companyId: string, keys: readonly string[]): Promise<Map<string, string>> {
  const { rows } = await client.query<{ key: string; ledger_id: string }>(
    `SELECT key, ledger_id FROM accounting_ledger_defaults WHERE company_id = $1 AND key = ANY($2::text[])`,
    [companyId, keys],
  );
  return new Map(rows.map((r) => [r.key, r.ledger_id]));
}

/** Serialises concurrent first-use provisioning for one company; released at COMMIT or ROLLBACK. */
export async function lockLedgerDefaults(client: PoolClient, companyId: string): Promise<void> {
  await client.query(`SELECT pg_advisory_xact_lock(hashtextextended('accounting_ledger_defaults:' || $1::text, 0))`, [companyId]);
}

export async function insertLedgerDefault(client: PoolClient, companyId: string, key: string, ledgerId: string, userId: string | null): Promise<void> {
  await client.query(
    `INSERT INTO accounting_ledger_defaults (company_id, key, ledger_id, updated_by) VALUES ($1, $2, $3, $4)
     ON CONFLICT (company_id, key) DO NOTHING`,
    [companyId, key, ledgerId, userId],
  );
}

// ------------------------------------------------------------------- T-1607

/** One posted voucher's net effect on one ledger (T-1607 D1): debit minus credit over its current lines. */
export interface LedgerVoucherNet {
  voucherId: string;
  number: string | null;
  type: string;
  date: string;
  reference: string | null;
  referenceDate: string | null;
  narration: string | null;
  /** Σ debit − Σ credit on the ledger; money in (a debit to a bank ledger) is positive. */
  amount: string;
  sourceModule: string;
  sourceType: string | null;
  sourceId: string | null;
}

/**
 * Posted vouchers with current lines on `ledgerId`, one row each, zero nets omitted. Either a date window (`to`, `from`)
 * or an explicit `voucherIds` set. Read-only, company-filtered; oldest first, capped by `limit`.
 */
export async function listLedgerVoucherNets(
  client: PoolClient,
  companyId: string,
  ledgerId: string,
  opts: { to?: string; from?: string; voucherIds?: string[]; limit?: number },
): Promise<LedgerVoucherNet[]> {
  const params: unknown[] = [companyId, ledgerId];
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
  const { rows } = await client.query<LedgerVoucherNet>(
    `SELECT v.id::text AS "voucherId", v.number, v.voucher_type::text AS type, v.voucher_date::text AS date, v.reference, v.reference_date::text AS "referenceDate",
            v.narration, sum(l.debit - l.credit)::text AS amount, v.source_module AS "sourceModule", v.source_type AS "sourceType", v.source_id::text AS "sourceId"
       FROM vouchers v
       JOIN voucher_lines l ON l.company_id = v.company_id AND l.voucher_id = v.id AND l.superseded_at IS NULL AND l.ledger_id = $2
      WHERE ${where.join(' AND ')}
      GROUP BY v.id
     HAVING sum(l.debit - l.credit) <> 0
      ORDER BY v.voucher_date, v.number, v.id${limit}`,
    params,
  );
  return rows;
}

// ------------------------------------------------------- settle-on-account reads (T-4202 D5)

export interface SettleableVoucherRow {
  id: string;
  number: string | null;
  date: string;
  voucherType: VoucherType;
  status: VoucherRow['status'];
  sourceType: string | null;
  sourceId: string | null;
  reversed: boolean;
  narration: string | null;
  lines: { lineNo: number; ledgerId: string; debit: string; credit: string }[];
}

interface SettleableDbRow {
  id: string; number: string | null; voucher_date: string; voucher_type: VoucherType; status: VoucherRow['status'];
  source_type: string | null; source_id: string | null; reversed: boolean; narration: string | null;
  lines: { lineNo: number; ledgerId: string; debit: string; credit: string }[];
}

const SETTLEABLE_SELECT = `
  SELECT v.id, v.number, to_char(v.voucher_date, 'YYYY-MM-DD') AS voucher_date, v.voucher_type, v.status,
         v.source_type, v.source_id, v.narration,
         EXISTS (SELECT 1 FROM vouchers r WHERE r.company_id = v.company_id AND r.reverses_voucher_id = v.id AND r.status = 'posted') AS reversed,
         COALESCE((SELECT json_agg(json_build_object('lineNo', l.line_no, 'ledgerId', l.ledger_id, 'debit', l.debit::text, 'credit', l.credit::text) ORDER BY l.line_no)
                     FROM voucher_lines l WHERE l.company_id = v.company_id AND l.voucher_id = v.id AND l.superseded_at IS NULL), '[]'::json) AS lines
    FROM vouchers v`;

function mapSettleable(r: SettleableDbRow): SettleableVoucherRow {
  return {
    id: r.id, number: r.number, date: r.voucher_date, voucherType: r.voucher_type, status: r.status,
    sourceType: r.source_type, sourceId: r.source_id, reversed: r.reversed, narration: r.narration, lines: r.lines,
  };
}

export async function findSettleableVoucher(client: PoolClient, companyId: string, id: string, forUpdate: boolean): Promise<SettleableVoucherRow | null> {
  if (forUpdate) {
    // Same row lock as lockVoucher; taken first so the aggregate subqueries below read a stable voucher.
    await client.query('SELECT 1 FROM vouchers WHERE company_id = $1 AND id = $2 FOR UPDATE', [companyId, id]);
  }
  const { rows } = await client.query<SettleableDbRow>(`${SETTLEABLE_SELECT} WHERE v.company_id = $1 AND v.id = $2`, [companyId, id]);
  return rows[0] ? mapSettleable(rows[0]) : null;
}

export async function listSettleableVouchers(
  client: PoolClient,
  companyId: string,
  filter: { ledgerIds: string[]; from?: string; to?: string; voucherIds?: string[] },
): Promise<SettleableVoucherRow[]> {
  if (filter.ledgerIds.length === 0) return [];
  const params: unknown[] = [companyId, filter.ledgerIds];
  let where = `v.company_id = $1 AND v.status = 'posted' AND v.voucher_type IN ('receipt','payment','journal')
    AND (v.source_type IS NULL OR v.source_type = 'statement_txn')
    AND NOT EXISTS (SELECT 1 FROM vouchers r WHERE r.company_id = v.company_id AND r.reverses_voucher_id = v.id AND r.status = 'posted')
    AND EXISTS (SELECT 1 FROM voucher_lines pl WHERE pl.company_id = v.company_id AND pl.voucher_id = v.id AND pl.superseded_at IS NULL AND pl.ledger_id = ANY($2::uuid[]))`;
  if (filter.from) { params.push(filter.from); where += ` AND v.voucher_date >= $${params.length}`; }
  if (filter.to) { params.push(filter.to); where += ` AND v.voucher_date <= $${params.length}`; }
  if (filter.voucherIds) { params.push(filter.voucherIds); where += ` AND v.id = ANY($${params.length}::uuid[])`; }
  const { rows } = await client.query<SettleableDbRow>(`${SETTLEABLE_SELECT} WHERE ${where} ORDER BY v.voucher_date DESC, v.number DESC, v.id`, params);
  return rows.map(mapSettleable);
}

/** M15: any posted or voided voucher, and every number that starts with `prefix` (voided ones keep theirs). */
export async function findImportState(client: PoolClient, companyId: string, prefix: string): Promise<{ hasVouchers: boolean; usedNumbers: string[] }> {
  const any = await client.query<{ yes: boolean }>(`SELECT EXISTS (SELECT 1 FROM vouchers WHERE company_id = $1 AND status IN ('posted','voided')) AS yes`, [companyId]);
  const { rows } = await client.query<{ number: string }>(`SELECT number FROM vouchers WHERE company_id = $1 AND starts_with(number, $2)`, [companyId, prefix]);
  return { hasVouchers: any.rows[0]?.yes === true, usedNumbers: rows.map((r) => r.number) };
}

/** K3: whether a voucher, voided ones included, already carries this number. */
export async function isNumberUsed(client: PoolClient, companyId: string, number: string): Promise<boolean> {
  const { rows } = await client.query(`SELECT 1 FROM vouchers WHERE company_id = $1 AND number = $2`, [companyId, number]);
  return rows.length > 0;
}

/** M15: posted debit less credit per ledger before `date` (and from `since` on, when given). */
export async function sumLedgersBefore(client: PoolClient, companyId: string, date: string, since: string | null): Promise<Map<string, string>> {
  const { rows } = await client.query<{ ledger_id: string; net: string }>(
    `SELECT l.ledger_id, sum(l.debit - l.credit)::text AS net
       FROM voucher_lines l JOIN vouchers v ON v.company_id = l.company_id AND v.id = l.voucher_id
      WHERE l.company_id = $1 AND l.superseded_at IS NULL AND v.status = 'posted' AND v.voucher_date < $2 AND ($3::date IS NULL OR v.voucher_date >= $3::date)
      GROUP BY l.ledger_id`,
    [companyId, date, since],
  );
  return new Map(rows.map((r) => [r.ledger_id, r.net]));
}

export interface ExportVoucherRow {
  id: string;
  type: VoucherRow['type'];
  date: string;
  number: string;
  reference: string | null;
  narration: string | null;
  lines: Array<{ ledgerId: string; debit: string; credit: string }>;
}

/** M15: posted vouchers of a period with their current lines. */
export async function listVouchersForExport(client: PoolClient, companyId: string, q: { from: string; to: string; limit: number }): Promise<ExportVoucherRow[]> {
  const { rows } = await client.query<ExportVoucherRow>(
    `SELECT v.id, v.voucher_type AS type, v.voucher_date::text AS date, COALESCE(v.number, '') AS number, v.reference, v.narration,
            (SELECT json_agg(json_build_object('ledgerId', l.ledger_id, 'debit', l.debit::text, 'credit', l.credit::text) ORDER BY l.line_no)
               FROM voucher_lines l WHERE l.company_id = v.company_id AND l.voucher_id = v.id AND l.superseded_at IS NULL) AS lines
       FROM vouchers v
      WHERE v.company_id = $1 AND v.status = 'posted' AND v.voucher_date BETWEEN $2 AND $3
      ORDER BY v.voucher_date, v.created_at, v.id LIMIT $4`,
    [companyId, q.from, q.to, q.limit],
  );
  return rows;
}
