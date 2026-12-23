import { SETTLEMENT_BASE_LIMIT, type ExpenseStatus, type SettlementBase, type SettlementBaseFilter } from '@books/shared';
import type { PoolClient } from 'pg';

/**
 * T-1503 data access for `expenses`, `expense_lines` and the receipt rows linked to an expense: plain
 * SQL through the caller's client, every statement filtering `company_id` on top of forced RLS
 * (HANDOFF section 9.8). No business logic. Only the expenses module writes these tables (section
 * 3.1). Column names come from the closed lists below, never from input.
 */

// ------------------------------------------------------------------ rows

export interface HeaderRow {
  id: string;
  status: ExpenseStatus;
  version: number;
  number: string | null;
  seriesKey: string | null;
  seriesSeq: string | null;
  financialYearId: string | null;
  date: string;
  paymentMode: 'paid' | 'payable';
  paidFromLedgerId: string | null;
  partyId: string | null;
  dueDate: string | null;
  vendorName: string | null;
  vendorGstin: string | null;
  vendorSnapshotName: string | null;
  vendorSnapshotGstin: string | null;
  vendorStateCode: string;
  vendorRegistered: boolean;
  vendorBillNumber: string | null;
  vendorBillKey: string | null;
  vendorBillDate: string | null;
  vendorBillFyId: string | null;
  recipientGstin: string | null;
  recipientStateCode: string | null;
  placeOfSupply: string;
  taxRegime: 'intra' | 'inter';
  pricesIncludeTax: boolean;
  roundOffEnabled: boolean;
  reference: string | null;
  notes: string | null;
  costCentreId: string | null;
  grossTotal: string;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  cessTotal: string;
  rcmTaxTotal: string;
  itcTotal: string;
  costTaxTotal: string;
  roundOff: string;
  grandTotal: string;
  recurringProfileId: string | null;
  recurringOccurrence: string | null;
  voucherId: string | null;
  idempotencyKey: string | null;
  idempotencyHash: string | null;
  createdBy: string;
  postedAt: string | null;
  voidReason: string | null;
  createdAt: string;
}

export interface LineRow {
  id: string;
  expenseId: string;
  lineNo: number;
  categoryId: string;
  categoryName: string;
  ledgerId: string;
  description: string | null;
  sacCode: string | null;
  amount: string;
  taxRateId: string | null;
  taxRate: string;
  cessRate: string;
  cgstRate: string;
  sgstRate: string;
  igstRate: string;
  taxableAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  cessAmount: string;
  reverseCharge: boolean;
  itcEligibility: 'eligible' | 'ineligible' | 'reversal';
  itcAmount: string;
  costTaxAmount: string;
  lineTotal: string;
}

type ColKind = 'text' | 'date' | 'num' | 'ts' | 'bool';
const HEADER_COLS: Record<keyof HeaderRow, ColKind> = {
  id: 'text',
  status: 'text',
  version: 'text',
  number: 'text',
  seriesKey: 'text',
  seriesSeq: 'num',
  financialYearId: 'text',
  date: 'date',
  paymentMode: 'text',
  paidFromLedgerId: 'text',
  partyId: 'text',
  dueDate: 'date',
  vendorName: 'text',
  vendorGstin: 'text',
  vendorSnapshotName: 'text',
  vendorSnapshotGstin: 'text',
  vendorStateCode: 'text',
  vendorRegistered: 'bool',
  vendorBillNumber: 'text',
  vendorBillKey: 'text',
  vendorBillDate: 'date',
  vendorBillFyId: 'text',
  recipientGstin: 'text',
  recipientStateCode: 'text',
  placeOfSupply: 'text',
  taxRegime: 'text',
  pricesIncludeTax: 'bool',
  roundOffEnabled: 'bool',
  reference: 'text',
  notes: 'text',
  costCentreId: 'text',
  grossTotal: 'num',
  taxableTotal: 'num',
  cgstTotal: 'num',
  sgstTotal: 'num',
  igstTotal: 'num',
  cessTotal: 'num',
  rcmTaxTotal: 'num',
  itcTotal: 'num',
  costTaxTotal: 'num',
  roundOff: 'num',
  grandTotal: 'num',
  recurringProfileId: 'text',
  recurringOccurrence: 'date',
  voucherId: 'text',
  idempotencyKey: 'text',
  idempotencyHash: 'text',
  createdBy: 'text',
  postedAt: 'ts',
  voidReason: 'text',
  createdAt: 'ts',
};

const ENUM_CAST: Partial<Record<keyof HeaderRow, string>> = {
  paymentMode: '::expense_payment_mode',
  taxRegime: '::sales_tax_regime',
};

const snake = (name: string): string => name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const camel = (name: string): string => name.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

function headerSelect(alias: string): string {
  return (Object.entries(HEADER_COLS) as Array<[string, ColKind]>)
    .map(([key, kind]) => {
      const col = `${alias}.${snake(key)}`;
      const as = snake(key);
      if (kind === 'date') return `to_char(${col}, 'YYYY-MM-DD') AS ${as}`;
      if (kind === 'num') return `${col}::text AS ${as}`;
      if (kind === 'ts') return `to_char(${col} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS ${as}`;
      return `${col} AS ${as}`;
    })
    .join(', ');
}

function mapRow<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) out[camel(k)] = v;
  return out as T;
}

const LINE_COLS = [
  'id',
  'expense_id',
  'line_no',
  'category_id',
  'category_name',
  'ledger_id',
  'description',
  'sac_code',
  'amount',
  'tax_rate_id',
  'tax_rate',
  'cess_rate',
  'cgst_rate',
  'sgst_rate',
  'igst_rate',
  'taxable_amount',
  'cgst_amount',
  'sgst_amount',
  'igst_amount',
  'cess_amount',
  'reverse_charge',
  'itc_eligibility',
  'itc_amount',
  'cost_tax_amount',
  'line_total',
] as const;
const LINE_NUMERIC = new Set([
  'amount',
  'tax_rate',
  'cess_rate',
  'cgst_rate',
  'sgst_rate',
  'igst_rate',
  'taxable_amount',
  'cgst_amount',
  'sgst_amount',
  'igst_amount',
  'cess_amount',
  'itc_amount',
  'cost_tax_amount',
  'line_total',
]);

const lineSelect = (alias: string): string => LINE_COLS.map((c) => (LINE_NUMERIC.has(c) ? `${alias}.${c}::text AS ${c}` : `${alias}.${c}`)).join(', ');

// ---------------------------------------------------------------- headers

export type HeaderWrite = Partial<Omit<HeaderRow, 'id' | 'version' | 'createdAt'>>;

export async function findHeader(client: PoolClient, companyId: string, id: string, forUpdate = false): Promise<HeaderRow | null> {
  const { rows } = await client.query(`SELECT ${headerSelect('h')} FROM expenses h WHERE h.company_id = $1 AND h.id = $2${forUpdate ? ' FOR UPDATE' : ''}`, [companyId, id]);
  return rows[0] ? mapRow<HeaderRow>(rows[0]) : null;
}

function writeParts(values: Record<string, unknown>, startAt: number): { cols: string[]; placeholders: string[]; params: unknown[] } {
  const cols: string[] = [];
  const placeholders: string[] = [];
  const params: unknown[] = [];
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) continue;
    if (!(key in HEADER_COLS)) throw new Error(`expenses repository: unknown header column "${key}".`);
    const k = key as keyof HeaderRow;
    cols.push(snake(key));
    params.push(value);
    const cast = ENUM_CAST[k] ?? (HEADER_COLS[k] === 'num' ? '::numeric' : '');
    placeholders.push(`$${startAt + params.length - 1}${cast}`);
  }
  return { cols, placeholders, params };
}

export async function insertHeader(client: PoolClient, companyId: string, values: HeaderWrite & { createdBy: string }): Promise<string> {
  const { cols, placeholders, params } = writeParts(values as Record<string, unknown>, 2);
  const { rows } = await client.query<{ id: string }>(`INSERT INTO expenses (company_id, ${cols.join(', ')}) VALUES ($1, ${placeholders.join(', ')}) RETURNING id`, [companyId, ...params]);
  return rows[0]!.id;
}

/** Updates the given columns and always bumps `version` and `updated_*`. Returns the new version. */
export async function updateHeader(client: PoolClient, companyId: string, id: string, values: HeaderWrite, updatedBy: string): Promise<number> {
  const { cols, placeholders, params } = writeParts(values as Record<string, unknown>, 4);
  const sets = cols.map((c, i) => `${c} = ${placeholders[i]}`);
  const { rows } = await client.query<{ version: number }>(
    `UPDATE expenses SET ${sets.length ? `${sets.join(', ')}, ` : ''}version = version + 1, updated_by = $3, updated_at = now()
      WHERE company_id = $1 AND id = $2 RETURNING version`,
    [companyId, id, updatedBy, ...params],
  );
  return rows[0]!.version;
}

/** Posting stamps: status, number, voucher, poster, approver and the vendor bill's financial year (recomputed at post). */
export async function markPosted(
  client: PoolClient,
  companyId: string,
  id: string,
  stamp: {
    number: string;
    seriesKey: string;
    seriesSeq: number;
    financialYearId: string;
    vendorBillFyId: string | null;
    voucherId: string;
    postedBy: string;
    approvedBy: string;
  },
): Promise<number> {
  const { rows } = await client.query<{ version: number }>(
    `UPDATE expenses
        SET status = 'posted', number = $3, series_key = $4, series_seq = $5, financial_year_id = $6, vendor_bill_fy_id = $7,
            voucher_id = $8, posted_by = $9, posted_at = now(), approved_by = $10, version = version + 1, updated_by = $9, updated_at = now()
      WHERE company_id = $1 AND id = $2 RETURNING version`,
    [companyId, id, stamp.number, stamp.seriesKey, stamp.seriesSeq, stamp.financialYearId, stamp.vendorBillFyId, stamp.voucherId, stamp.postedBy, stamp.approvedBy],
  );
  return rows[0]!.version;
}

export async function markDiscarded(client: PoolClient, companyId: string, id: string, updatedBy: string): Promise<void> {
  await client.query(`UPDATE expenses SET status = 'discarded', version = version + 1, updated_by = $3, updated_at = now() WHERE company_id = $1 AND id = $2`, [companyId, id, updatedBy]);
}

export async function markVoided(client: PoolClient, companyId: string, id: string, userId: string, reason: string): Promise<void> {
  await client.query(
    `UPDATE expenses
        SET status = 'voided', voided_by = $3, voided_at = now(), void_reason = $4, version = version + 1, updated_by = $3, updated_at = now()
      WHERE company_id = $1 AND id = $2`,
    [companyId, id, userId, reason],
  );
}

export async function findByIdempotencyKey(client: PoolClient, companyId: string, key: string): Promise<HeaderRow | null> {
  const { rows } = await client.query(`SELECT ${headerSelect('h')} FROM expenses h WHERE h.company_id = $1 AND h.idempotency_key = $2`, [companyId, key]);
  return rows[0] ? mapRow<HeaderRow>(rows[0]) : null;
}

/** Serialises same-key requests inside the transaction (the voucher engine's D18 pattern). */
export async function lockIdempotencyKey(client: PoolClient, companyId: string, key: string): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`expenses-idem:${companyId}:${key}`]);
}

export async function today(client: PoolClient): Promise<string> {
  const { rows } = await client.query<{ d: string }>(`SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date)::text AS d`);
  return rows[0]!.d;
}

// ------------------------------------------------------------------ lines

export interface LineWrite {
  lineNo: number;
  categoryId: string;
  categoryName: string;
  ledgerId: string;
  description: string | null;
  sacCode: string | null;
  amount: string;
  taxRateId: string | null;
  taxRate: string;
  cessRate: string;
  cgstRate: string;
  sgstRate: string;
  igstRate: string;
  taxableAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  cessAmount: string;
  reverseCharge: boolean;
  itcEligibility: 'eligible' | 'ineligible' | 'reversal';
  itcAmount: string;
  costTaxAmount: string;
  lineTotal: string;
}

export async function listLines(client: PoolClient, companyId: string, expenseId: string): Promise<LineRow[]> {
  const { rows } = await client.query(`SELECT ${lineSelect('l')} FROM expense_lines l WHERE l.company_id = $1 AND l.expense_id = $2 ORDER BY l.line_no`, [companyId, expenseId]);
  return rows.map((r) => mapRow<LineRow>(r));
}

export async function deleteLines(client: PoolClient, companyId: string, expenseId: string): Promise<void> {
  await client.query(`DELETE FROM expense_lines WHERE company_id = $1 AND expense_id = $2`, [companyId, expenseId]);
}

const WRITE_LINE_KEYS = [
  'lineNo',
  'categoryId',
  'categoryName',
  'ledgerId',
  'description',
  'sacCode',
  'amount',
  'taxRateId',
  'taxRate',
  'cessRate',
  'cgstRate',
  'sgstRate',
  'igstRate',
  'taxableAmount',
  'cgstAmount',
  'sgstAmount',
  'igstAmount',
  'cessAmount',
  'reverseCharge',
  'itcEligibility',
  'itcAmount',
  'costTaxAmount',
  'lineTotal',
] as const satisfies ReadonlyArray<keyof LineWrite>;

export async function insertLines(client: PoolClient, companyId: string, expenseId: string, lines: LineWrite[]): Promise<void> {
  if (lines.length === 0) return;
  const params: unknown[] = [companyId, expenseId];
  const tuples: string[] = [];
  for (const line of lines) {
    const ph = WRITE_LINE_KEYS.map((key) => {
      params.push(line[key]);
      const cast = key === 'itcEligibility' ? '::purchase_itc_eligibility' : LINE_NUMERIC.has(snake(key)) ? '::numeric' : '';
      return `$${params.length}${cast}`;
    });
    tuples.push(`($1, $2, ${ph.join(', ')})`);
  }
  await client.query(`INSERT INTO expense_lines (company_id, expense_id, ${WRITE_LINE_KEYS.map(snake).join(', ')}) VALUES ${tuples.join(', ')}`, params);
}

// ------------------------------------------------------------------- list

export interface ListFilter {
  status?: ExpenseStatus | undefined;
  paymentMode?: 'paid' | 'payable' | undefined;
  partyId?: string | undefined;
  categoryId?: string | undefined;
  paidFromLedgerId?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  hasReceipt?: boolean | undefined;
  /** T-1506: only the drafts a recurring profile generated. */
  recurringProfileId?: string | undefined;
  search?: string | undefined;
  /** Restricts to these ids (review-state filter). */
  onlyIds?: string[] | undefined;
  sort: 'date' | 'number' | 'grandTotal';
  order: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

const SORT_COLUMN = { date: 'h.date', number: 'h.number', grandTotal: 'h.grand_total' } as const;

export async function listHeaders(client: PoolClient, companyId: string, f: ListFilter): Promise<{ rows: HeaderRow[]; total: number }> {
  const params: unknown[] = [companyId];
  const where = ['h.company_id = $1'];
  const add = (sql: string, value: unknown): void => {
    params.push(value);
    where.push(sql.replaceAll('?', `$${params.length}`));
  };
  if (f.status) add('h.status = ?::expense_status', f.status);
  if (f.paymentMode) add('h.payment_mode = ?::expense_payment_mode', f.paymentMode);
  if (f.partyId) add('h.party_id = ?::uuid', f.partyId);
  if (f.paidFromLedgerId) add('h.paid_from_ledger_id = ?::uuid', f.paidFromLedgerId);
  if (f.from) add('h.date >= ?::date', f.from);
  if (f.to) add('h.date <= ?::date', f.to);
  if (f.recurringProfileId) add('h.recurring_profile_id = ?::uuid', f.recurringProfileId);
  if (f.onlyIds) add('h.id = ANY(?::uuid[])', f.onlyIds);
  if (f.categoryId) add('EXISTS (SELECT 1 FROM expense_lines cl WHERE cl.company_id = h.company_id AND cl.expense_id = h.id AND cl.category_id = ?::uuid)', f.categoryId);
  if (f.hasReceipt !== undefined) {
    const exists = 'EXISTS (SELECT 1 FROM expense_receipts r WHERE r.company_id = h.company_id AND r.expense_id = h.id AND r.deleted_at IS NULL)';
    where.push(f.hasReceipt ? exists : `NOT ${exists}`);
  }
  if (f.search) {
    const like = `%${f.search.replace(/[\\%_]/g, '\\$&')}%`;
    add('(h.number ILIKE ? OR h.vendor_snapshot_name ILIKE ? OR h.vendor_bill_number ILIKE ?)', like);
  }
  const whereSql = where.join(' AND ');
  const total = await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM expenses h WHERE ${whereSql}`, params);
  const dir = f.order === 'asc' ? 'ASC' : 'DESC';
  const { rows } = await client.query(
    `SELECT ${headerSelect('h')} FROM expenses h WHERE ${whereSql}
      ORDER BY ${SORT_COLUMN[f.sort]} ${dir} NULLS LAST, h.created_at ${dir}, h.id
      LIMIT ${f.pageSize} OFFSET ${(f.page - 1) * f.pageSize}`,
    params,
  );
  return { rows: rows.map((r) => mapRow<HeaderRow>(r)), total: Number(total.rows[0]?.n ?? '0') };
}

// ---------------------------------------------------------------- readers

export async function listUserNames(client: PoolClient, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const { rows } = await client.query<{ id: string; full_name: string }>(`SELECT id, full_name FROM users WHERE id = ANY($1::uuid[])`, [unique]);
  return new Map(rows.map((r) => [r.id, r.full_name]));
}

/** Category names of each expense's lines, in line order (one query for a page). */
export async function listCategoryNames(client: PoolClient, companyId: string, expenseIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (expenseIds.length === 0) return out;
  const { rows } = await client.query<{ expense_id: string; category_name: string }>(
    `SELECT expense_id, category_name FROM expense_lines WHERE company_id = $1 AND expense_id = ANY($2::uuid[]) ORDER BY expense_id, line_no`,
    [companyId, expenseIds],
  );
  for (const r of rows) {
    const list = out.get(r.expense_id) ?? [];
    list.push(r.category_name);
    out.set(r.expense_id, list);
  }
  return out;
}

export interface ReceiptRow {
  id: string;
  expenseId: string | null;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  status: 'queued' | 'processing' | 'extracted' | 'failed';
  uploadedBy: string;
  createdAt: string;
}

const RECEIPT_COLS = `id, expense_id, file_name, content_type, size_bytes, status, uploaded_by,
            to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at`;

interface ReceiptDb {
  id: string;
  expense_id: string | null;
  file_name: string;
  content_type: string;
  size_bytes: number;
  status: ReceiptRow['status'];
  uploaded_by: string;
  created_at: string;
}

const mapReceipt = (r: ReceiptDb): ReceiptRow => ({
  id: r.id,
  expenseId: r.expense_id,
  fileName: r.file_name,
  contentType: r.content_type,
  sizeBytes: r.size_bytes,
  status: r.status,
  uploadedBy: r.uploaded_by,
  createdAt: r.created_at,
});

/** Live receipts linked to the given expenses (one query), oldest first. */
export async function listReceipts(client: PoolClient, companyId: string, expenseIds: string[]): Promise<ReceiptRow[]> {
  if (expenseIds.length === 0) return [];
  const { rows } = await client.query<ReceiptDb>(
    `SELECT ${RECEIPT_COLS} FROM expense_receipts
      WHERE company_id = $1 AND expense_id = ANY($2::uuid[]) AND deleted_at IS NULL ORDER BY created_at, id`,
    [companyId, expenseIds],
  );
  return rows.map(mapReceipt);
}

/**
 * D8: lock the named receipts (ascending id, so two saves cannot deadlock) and return them. A receipt that is
 * not live, not of this company, or linked to another expense is reported by the caller from what comes back.
 */
export async function lockReceipts(client: PoolClient, companyId: string, ids: string[]): Promise<ReceiptRow[]> {
  if (ids.length === 0) return [];
  const { rows } = await client.query<ReceiptDb>(
    `SELECT ${RECEIPT_COLS} FROM expense_receipts
      WHERE company_id = $1 AND id = ANY($2::uuid[]) AND deleted_at IS NULL ORDER BY id FOR UPDATE`,
    [companyId, ids],
  );
  return rows.map(mapReceipt);
}

export async function countLiveReceipts(client: PoolClient, companyId: string, expenseId: string): Promise<number> {
  const { rows } = await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM expense_receipts WHERE company_id = $1 AND expense_id = $2 AND deleted_at IS NULL`, [companyId, expenseId]);
  return Number(rows[0]?.n ?? '0');
}

/** D8: link an unlinked receipt to the expense (the caller checked it is live and unlinked). */
export async function linkReceipt(client: PoolClient, companyId: string, receiptId: string, expenseId: string, userId: string): Promise<void> {
  await client.query(`UPDATE expense_receipts SET expense_id = $3, linked_by = $4, linked_at = now() WHERE company_id = $1 AND id = $2 AND expense_id IS NULL AND deleted_at IS NULL`, [
    companyId,
    receiptId,
    expenseId,
    userId,
  ]);
}

export async function receiptCounts(client: PoolClient, companyId: string, expenseIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const r of await listReceipts(client, companyId, expenseIds)) if (r.expenseId) out.set(r.expenseId, (out.get(r.expenseId) ?? 0) + 1);
  return out;
}

export interface DuplicateBill {
  id: string;
  number: string | null;
  status: ExpenseStatus;
}

/**
 * D4 and T-1501 D10: other expenses of the same vendor identity (party, else GSTIN) with the same bill key in the
 * same financial year (`fyId` null matches a null year). `statuses` picks posted (blocking) or draft (warning).
 */
export async function findDuplicateBills(
  client: PoolClient,
  companyId: string,
  q: { partyId: string | null; vendorGstin: string | null; fyId: string | null; key: string; excludeId: string; statuses: ExpenseStatus[] },
): Promise<DuplicateBill[]> {
  if (!q.partyId && !q.vendorGstin) return [];
  const { rows } = await client.query<DuplicateBill>(
    `SELECT id, number, status FROM expenses
      WHERE company_id = $1 AND vendor_bill_key = $2 AND vendor_bill_fy_id IS NOT DISTINCT FROM $3::uuid AND id <> $4
        AND status = ANY($5::expense_status[])
        AND ( ($6::uuid IS NOT NULL AND party_id = $6::uuid) OR ($6::uuid IS NULL AND party_id IS NULL AND vendor_snapshot_gstin = $7) )
      ORDER BY created_at, id`,
    [companyId, q.key, q.fyId, q.excludeId, q.statuses, q.partyId, q.vendorGstin],
  );
  return rows;
}

/** D11: does the party appear on any expense that is not discarded? */
export async function partyHasExpenses(client: PoolClient, companyId: string, partyId: string): Promise<boolean> {
  const { rows } = await client.query(`SELECT 1 FROM expenses WHERE company_id = $1 AND party_id = $2 AND status <> 'discarded' LIMIT 1`, [companyId, partyId]);
  return rows.length > 0;
}

/** The name of a recurring profile linked from an expense, if any. */
export async function recurringProfileName(client: PoolClient, companyId: string, profileId: string): Promise<string | null> {
  const { rows } = await client.query<{ name: string }>(`SELECT name FROM expense_recurring_profiles WHERE company_id = $1 AND id = $2`, [companyId, profileId]);
  return rows[0]?.name ?? null;
}

/**
 * T-1602 D1: settlement base figures of payable expenses (party set, `payment_mode = 'payable'`). Expenses
 * have no credit notes, so `adjustments` is always 0.00. `ids` returns any status; otherwise posted only. Read-only.
 */
export async function listPayableSettlementBases(client: PoolClient, companyId: string, f: SettlementBaseFilter): Promise<SettlementBase[]> {
  const args: unknown[] = [companyId];
  const where = [`d.company_id = $1`, `d.payment_mode = 'payable'`, `d.party_id IS NOT NULL`];
  if (f.partyId) { args.push(f.partyId); where.push(`d.party_id = $${args.length}::uuid`); }
  if (f.ids) { args.push(f.ids); where.push(`d.id = ANY($${args.length}::uuid[])`); }
  else where.push(`d.status = 'posted'`);
  if (f.status) { args.push(f.status); where.push(`d.status = $${args.length}::expense_status`); }
  const { rows } = await client.query<{ id: string; number: string | null; date: string; due_date: string | null; party_id: string; party_name: string; status: string; grand_total: string }>(
    `SELECT d.id, d.number, d.date::text AS date, d.due_date::text AS due_date, d.party_id, COALESCE(d.vendor_snapshot_name, d.vendor_name, '') AS party_name,
            d.status::text AS status, d.grand_total::text AS grand_total
       FROM expenses d
      WHERE ${where.join(' AND ')}
      ORDER BY d.due_date NULLS LAST, d.date, d.number, d.id
      LIMIT ${SETTLEMENT_BASE_LIMIT} OFFSET ${Number(f.offset ?? 0)}`,
    args,
  );
  return rows.map((r) => ({
    id: r.id, number: r.number, date: r.date, dueDate: r.due_date, partyId: r.party_id, partyName: r.party_name,
    status: r.status, partyAmount: r.grand_total, adjustments: '0.00',
  }));
}

/** T-2003: draft expenses dated in the range, for the year-end checklist. */
export async function listDraftIdsInRange(client: PoolClient, companyId: string, from: string, to: string): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT id FROM expenses WHERE company_id = $1 AND status = 'draft' AND date BETWEEN $2::date AND $3::date`,
    [companyId, from, to],
  );
  return rows.map((r) => r.id);
}
