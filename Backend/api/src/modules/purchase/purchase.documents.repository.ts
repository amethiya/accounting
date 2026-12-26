import { type PriceHistoryRow, SETTLEMENT_BASE_LIMIT, type LotPickView, type PurchaseDocStatus, type PurchaseDocType, type SettlementBase, type SettlementBaseFilter } from '@books/shared';
import type { PoolClient } from 'pg';

/**
 * T-1402 data access for `purchase_documents`, `purchase_document_lines` and the read of
 * `purchase_attachments`: plain SQL through the caller's client, every statement filtering
 * `company_id` on top of forced RLS (HANDOFF section 9.8). No business logic. Only the purchase
 * module writes these tables (section 3.1). Column names come from the closed lists below, never
 * from input.
 */

// ------------------------------------------------------------------ rows

export interface HeaderRow {
  id: string;
  docType: PurchaseDocType;
  status: PurchaseDocStatus;
  version: number;
  number: string | null;
  seriesKey: string | null;
  seriesSeq: string | null;
  financialYearId: string | null;
  date: string;
  dueDate: string | null;
  expectedDate: string | null;
  supplierId: string;
  supplierName: string;
  supplierGstin: string | null;
  supplierStateCode: string;
  supplierAddress: string | null;
  supplierBillNumber: string | null;
  supplierBillKey: string | null;
  supplierBillDate: string | null;
  supplierBillFyId: string | null;
  supplierBillTotal: string | null;
  recipientGstin: string | null;
  recipientStateCode: string | null;
  placeOfSupply: string;
  taxRegime: 'intra' | 'inter';
  pricesIncludeTax: boolean;
  roundOffEnabled: boolean;
  purchaseLedgerId: string | null;
  godownId: string | null;
  supplierReference: string | null;
  notes: string | null;
  terms: string | null;
  grossTotal: string;
  discountTotal: string;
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
  closedAt: string | null;
  closeReason: string | null;
  debitNoteKind: 'return' | 'adjustment' | null;
  originalBillId: string | null;
  reason: string | null;
  voucherId: string | null;
  idempotencyKey: string | null;
  idempotencyHash: string | null;
  createdBy: string;
  issuedAt: string | null;
  voidReason: string | null;
  createdAt: string;
}

export interface LineRow {
  id: string;
  documentId: string;
  lineNo: number;
  lineKind: 'quantity' | 'value';
  itemId: string;
  itemName: string;
  itemType: 'goods' | 'service';
  description: string | null;
  hsnCode: string | null;
  unit: string;
  godownId: string | null;
  /** How many of the item's own unit one `unit` holds. */
  unitFactor: string;
  quantity: string | null;
  /** Given without charge, in `unit`. */
  freeQuantity: string;
  /** (quantity + free) in the item's own unit: what moves in stock. The database works it out. */
  stockQuantity: string | null;
  rate: string | null;
  discountKind: 'percent' | 'amount' | null;
  discountValue: string | null;
  grossAmount: string;
  discountAmount: string;
  taxableAmount: string;
  taxRateId: string;
  taxRate: string;
  cessRate: string;
  cgstRate: string;
  sgstRate: string;
  igstRate: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  cessAmount: string;
  reverseCharge: boolean;
  itcEligibility: 'eligible' | 'ineligible' | 'reversal';
  itcAmount: string;
  costTaxAmount: string;
  stockUnitCost: string | null;
  lineTotal: string;
  sourceDocumentId: string | null;
  sourceLineId: string | null;
  /** Batches or serial numbers; once posted, the ones that really moved. */
  lots: LotPickView[];
  /** Joined: the source document's type and number. */
  sourceDocType: PurchaseDocType | null;
  sourceNumber: string | null;
}

type ColKind = 'text' | 'date' | 'num' | 'ts';
const HEADER_COLS: Record<keyof HeaderRow, ColKind> = {
  id: 'text',
  docType: 'text',
  status: 'text',
  version: 'text',
  number: 'text',
  seriesKey: 'text',
  seriesSeq: 'num',
  financialYearId: 'text',
  date: 'date',
  dueDate: 'date',
  expectedDate: 'date',
  supplierId: 'text',
  supplierName: 'text',
  supplierGstin: 'text',
  supplierStateCode: 'text',
  supplierAddress: 'text',
  supplierBillNumber: 'text',
  supplierBillKey: 'text',
  supplierBillDate: 'date',
  supplierBillFyId: 'text',
  supplierBillTotal: 'num',
  recipientGstin: 'text',
  recipientStateCode: 'text',
  placeOfSupply: 'text',
  taxRegime: 'text',
  pricesIncludeTax: 'text',
  roundOffEnabled: 'text',
  purchaseLedgerId: 'text',
  godownId: 'text',
  supplierReference: 'text',
  notes: 'text',
  terms: 'text',
  grossTotal: 'num',
  discountTotal: 'num',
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
  closedAt: 'ts',
  closeReason: 'text',
  debitNoteKind: 'text',
  originalBillId: 'text',
  reason: 'text',
  voucherId: 'text',
  idempotencyKey: 'text',
  idempotencyHash: 'text',
  createdBy: 'text',
  issuedAt: 'ts',
  voidReason: 'text',
  createdAt: 'ts',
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
  'document_id',
  'line_no',
  'line_kind',
  'item_id',
  'item_name',
  'item_type',
  'description',
  'hsn_code',
  'unit',
  'godown_id',
  'quantity',
  'unit_factor',
  'free_quantity',
  'stock_quantity',
  'rate',
  'discount_kind',
  'discount_value',
  'gross_amount',
  'discount_amount',
  'taxable_amount',
  'tax_rate_id',
  'tax_rate',
  'cess_rate',
  'cgst_rate',
  'sgst_rate',
  'igst_rate',
  'cgst_amount',
  'sgst_amount',
  'igst_amount',
  'cess_amount',
  'reverse_charge',
  'itc_eligibility',
  'itc_amount',
  'cost_tax_amount',
  'stock_unit_cost',
  'line_total',
  'source_document_id',
  'source_line_id',
  'lots',
] as const;
const LINE_NUMERIC = new Set([
  'quantity',
  'unit_factor',
  'free_quantity',
  'stock_quantity',
  'rate',
  'discount_value',
  'gross_amount',
  'discount_amount',
  'taxable_amount',
  'tax_rate',
  'cess_rate',
  'cgst_rate',
  'sgst_rate',
  'igst_rate',
  'cgst_amount',
  'sgst_amount',
  'igst_amount',
  'cess_amount',
  'itc_amount',
  'cost_tax_amount',
  'stock_unit_cost',
  'line_total',
]);

function lineSelect(alias: string): string {
  const cols = LINE_COLS.map((c) => (LINE_NUMERIC.has(c) ? `${alias}.${c}::text AS ${c}` : `${alias}.${c}`));
  return `${cols.join(', ')},
          sd.doc_type AS source_doc_type, sd.number AS source_number`;
}

// ---------------------------------------------------------------- headers

export type HeaderWrite = Partial<Omit<HeaderRow, 'id' | 'version' | 'createdAt'>> & { companyId?: never };

export async function findHeader(client: PoolClient, companyId: string, id: string, forUpdate = false): Promise<HeaderRow | null> {
  const { rows } = await client.query(
    `SELECT ${headerSelect('h')} FROM purchase_documents h WHERE h.company_id = $1 AND h.id = $2${forUpdate ? ' FOR UPDATE' : ''}`,
    [companyId, id],
  );
  return rows[0] ? mapRow<HeaderRow>(rows[0]) : null;
}

export async function findHeaders(client: PoolClient, companyId: string, ids: string[]): Promise<HeaderRow[]> {
  if (ids.length === 0) return [];
  const { rows } = await client.query(`SELECT ${headerSelect('h')} FROM purchase_documents h WHERE h.company_id = $1 AND h.id = ANY($2::uuid[])`, [companyId, ids]);
  return rows.map((r) => mapRow<HeaderRow>(r));
}

/** Writable columns, in the order they are bound. */
function writeParts(values: Record<string, unknown>, startAt: number): { cols: string[]; placeholders: string[]; params: unknown[] } {
  const cols: string[] = [];
  const placeholders: string[] = [];
  const params: unknown[] = [];
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) continue;
    if (!(key in HEADER_COLS)) throw new Error(`purchase repository: unknown header column "${key}".`);
    cols.push(snake(key));
    params.push(value);
    placeholders.push(`$${startAt + params.length - 1}${HEADER_COLS[key as keyof HeaderRow] === 'num' ? '::numeric' : ''}`);
  }
  return { cols, placeholders, params };
}

export async function insertHeader(client: PoolClient, companyId: string, values: HeaderWrite & { docType: PurchaseDocType; createdBy: string }): Promise<string> {
  const { cols, placeholders, params } = writeParts(values as Record<string, unknown>, 2);
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO purchase_documents (company_id, ${cols.join(', ')}) VALUES ($1, ${placeholders.join(', ')}) RETURNING id`,
    [companyId, ...params],
  );
  return rows[0]!.id;
}

/** Updates the given columns and always bumps `version` and `updated_*`. Returns the new version. */
export async function updateHeader(client: PoolClient, companyId: string, id: string, values: HeaderWrite, updatedBy: string): Promise<number> {
  const { cols, placeholders, params } = writeParts(values as Record<string, unknown>, 4);
  const sets = cols.map((c, i) => `${c} = ${placeholders[i]}`);
  const { rows } = await client.query<{ version: number }>(
    `UPDATE purchase_documents SET ${sets.length ? `${sets.join(', ')}, ` : ''}version = version + 1, updated_by = $3, updated_at = now()
      WHERE company_id = $1 AND id = $2 RETURNING version`,
    [companyId, id, updatedBy, ...params],
  );
  return rows[0]!.version;
}

/** Posting stamps: status, number, voucher, issuer, approver, and the supplier bill's financial year (recomputed at post). */
export async function markPosted(
  client: PoolClient,
  companyId: string,
  id: string,
  stamp: {
    number: string;
    seriesKey: string;
    seriesSeq: number;
    financialYearId: string;
    supplierBillFyId: string | null;
    voucherId: string;
    issuedBy: string;
    approvedBy: string;
    updatedBy: string;
  },
): Promise<number> {
  const { rows } = await client.query<{ version: number }>(
    `UPDATE purchase_documents
        SET status = 'posted', number = $3, series_key = $4, series_seq = $5, financial_year_id = $6, supplier_bill_fy_id = $7,
            voucher_id = $8, issued_by = $9, issued_at = now(), approved_by = $10, version = version + 1, updated_by = $11, updated_at = now()
      WHERE company_id = $1 AND id = $2 RETURNING version`,
    [companyId, id, stamp.number, stamp.seriesKey, stamp.seriesSeq, stamp.financialYearId, stamp.supplierBillFyId, stamp.voucherId, stamp.issuedBy, stamp.approvedBy, stamp.updatedBy],
  );
  return rows[0]!.version;
}

export async function markDiscarded(client: PoolClient, companyId: string, id: string, updatedBy: string): Promise<void> {
  await client.query(
    `UPDATE purchase_documents SET status = 'discarded', version = version + 1, updated_by = $3, updated_at = now() WHERE company_id = $1 AND id = $2`,
    [companyId, id, updatedBy],
  );
}

export async function markVoided(client: PoolClient, companyId: string, id: string, userId: string, reason: string): Promise<void> {
  await client.query(
    `UPDATE purchase_documents
        SET status = 'voided', voided_by = $3, voided_at = now(), void_reason = $4, version = version + 1, updated_by = $3, updated_at = now()
      WHERE company_id = $1 AND id = $2`,
    [companyId, id, userId, reason],
  );
}

export async function findByIdempotencyKey(client: PoolClient, companyId: string, key: string): Promise<HeaderRow | null> {
  const { rows } = await client.query(`SELECT ${headerSelect('h')} FROM purchase_documents h WHERE h.company_id = $1 AND h.idempotency_key = $2`, [companyId, key]);
  return rows[0] ? mapRow<HeaderRow>(rows[0]) : null;
}

/** Serialises same-key requests inside the transaction (the voucher engine's D18 pattern). */
export async function lockIdempotencyKey(client: PoolClient, companyId: string, key: string): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`purchase-idem:${companyId}:${key}`]);
}

export async function today(client: PoolClient): Promise<string> {
  const { rows } = await client.query<{ d: string }>(`SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date)::text AS d`);
  return rows[0]!.d;
}

// ------------------------------------------------------------------ lines

export interface LineWrite {
  lineNo: number;
  lineKind: 'quantity' | 'value';
  itemId: string;
  itemName: string;
  itemType: 'goods' | 'service';
  description: string | null;
  hsnCode: string | null;
  unit: string;
  godownId: string | null;
  /** How many of the item's own unit one `unit` holds. */
  unitFactor: string;
  quantity: string | null;
  /** Given without charge, in `unit`. */
  freeQuantity: string;
  rate: string | null;
  discountKind: 'percent' | 'amount' | null;
  discountValue: string | null;
  grossAmount: string;
  discountAmount: string;
  taxableAmount: string;
  taxRateId: string;
  taxRate: string;
  cessRate: string;
  cgstRate: string;
  sgstRate: string;
  igstRate: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  cessAmount: string;
  reverseCharge: boolean;
  itcEligibility: 'eligible' | 'ineligible' | 'reversal';
  itcAmount: string;
  costTaxAmount: string;
  stockUnitCost: string | null;
  lineTotal: string;
  sourceDocumentId: string | null;
  sourceLineId: string | null;
  lots: LotPickView[];
}

export async function listLines(client: PoolClient, companyId: string, documentId: string): Promise<LineRow[]> {
  const { rows } = await client.query(
    `SELECT ${lineSelect('l')}
       FROM purchase_document_lines l
       LEFT JOIN purchase_documents sd ON sd.company_id = l.company_id AND sd.id = l.source_document_id
      WHERE l.company_id = $1 AND l.document_id = $2 ORDER BY l.line_no`,
    [companyId, documentId],
  );
  return rows.map((r) => mapRow<LineRow>(r));
}

export async function deleteLines(client: PoolClient, companyId: string, documentId: string): Promise<void> {
  await client.query(`DELETE FROM purchase_document_lines WHERE company_id = $1 AND document_id = $2`, [companyId, documentId]);
}

const WRITE_LINE_KEYS = [
  'lineNo',
  'lineKind',
  'itemId',
  'itemName',
  'itemType',
  'description',
  'hsnCode',
  'unit',
  'godownId',
  'unitFactor',
  'quantity',
  'freeQuantity',
  'rate',
  'discountKind',
  'discountValue',
  'grossAmount',
  'discountAmount',
  'taxableAmount',
  'taxRateId',
  'taxRate',
  'cessRate',
  'cgstRate',
  'sgstRate',
  'igstRate',
  'cgstAmount',
  'sgstAmount',
  'igstAmount',
  'cessAmount',
  'reverseCharge',
  'itcEligibility',
  'itcAmount',
  'costTaxAmount',
  'stockUnitCost',
  'lineTotal',
  'sourceDocumentId',
  'sourceLineId',
  'lots',
] as const satisfies ReadonlyArray<keyof LineWrite>;

const CAST: Partial<Record<(typeof WRITE_LINE_KEYS)[number], string>> = {
  lineKind: '::sales_line_kind',
  itemType: '::item_type',
  discountKind: '::sales_discount_kind',
  lots: '::jsonb',
  itcEligibility: '::purchase_itc_eligibility',
};

export async function insertLines(client: PoolClient, companyId: string, documentId: string, lines: LineWrite[]): Promise<void> {
  if (lines.length === 0) return;
  const params: unknown[] = [companyId, documentId];
  const tuples: string[] = [];
  for (const line of lines) {
    const ph = WRITE_LINE_KEYS.map((key) => {
      params.push(key === 'lots' ? JSON.stringify(line.lots) : line[key]);
      const isNum = LINE_NUMERIC.has(snake(key));
      return `$${params.length}${CAST[key] ?? (isNum ? '::numeric' : '')}`;
    });
    tuples.push(`($1, $2, ${ph.join(', ')})`);
  }
  await client.query(`INSERT INTO purchase_document_lines (company_id, document_id, ${WRITE_LINE_KEYS.map(snake).join(', ')}) VALUES ${tuples.join(', ')}`, params);
}

/** The batches that really moved, written to the lines while the document is still a draft (posting closes it last). */
export async function saveLineLots(client: PoolClient, companyId: string, lots: ReadonlyMap<string, LotPickView[]>): Promise<void> {
  if (lots.size === 0) return;
  await client.query(
    `UPDATE purchase_document_lines l SET lots = t.lots FROM unnest($2::uuid[], $3::jsonb[]) AS t(id, lots) WHERE l.company_id = $1 AND l.id = t.id`,
    [companyId, [...lots.keys()], [...lots.values()].map((v) => JSON.stringify(v))],
  );
}

// ------------------------------------------------------------------- list

export interface ListFilter {
  docType: PurchaseDocType;
  status?: PurchaseDocStatus | undefined;
  supplierId?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  dueFrom?: string | undefined;
  dueTo?: string | undefined;
  overdue?: boolean | undefined;
  /** Debit notes only (T-1405). */
  kind?: 'return' | 'adjustment' | undefined;
  billId?: string | undefined;
  search?: string | undefined;
  /** Restricts to these ids (review-state filter). */
  onlyIds?: string[] | undefined;
  sort: 'date' | 'number' | 'grandTotal' | 'dueDate' | 'supplierBillDate' | 'expectedDate';
  order: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

const SORT_COLUMN = {
  date: 'h.date',
  number: 'h.number',
  grandTotal: 'h.grand_total',
  dueDate: 'h.due_date',
  supplierBillDate: 'h.supplier_bill_date',
  expectedDate: 'h.expected_date',
} as const;

export async function listHeaders(client: PoolClient, companyId: string, f: ListFilter): Promise<{ rows: HeaderRow[]; total: number }> {
  const params: unknown[] = [companyId, f.docType];
  const where = ['h.company_id = $1', 'h.doc_type = $2::purchase_doc_type'];
  const add = (sql: string, value: unknown): void => {
    params.push(value);
    where.push(sql.replaceAll('?', `$${params.length}`));
  };
  if (f.status) add('h.status = ?::purchase_doc_status', f.status);
  if (f.supplierId) add('h.supplier_id = ?::uuid', f.supplierId);
  if (f.from) add('h.date >= ?::date', f.from);
  if (f.to) add('h.date <= ?::date', f.to);
  if (f.dueFrom) add('h.due_date >= ?::date', f.dueFrom);
  if (f.dueTo) add('h.due_date <= ?::date', f.dueTo);
  if (f.onlyIds) add('h.id = ANY(?::uuid[])', f.onlyIds);
  if (f.kind) add('h.debit_note_kind = ?::debit_note_kind', f.kind);
  if (f.billId) add('h.original_bill_id = ?::uuid', f.billId);
  if (f.overdue === true) where.push(`h.status = 'posted' AND h.due_date < (now() AT TIME ZONE 'Asia/Kolkata')::date`);
  if (f.search) {
    const like = `%${f.search.replace(/[\\%_]/g, '\\$&')}%`;
    add('(h.number ILIKE ? OR h.supplier_bill_number ILIKE ? OR h.supplier_name ILIKE ?)', like);
  }
  const whereSql = where.join(' AND ');
  const total = await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM purchase_documents h WHERE ${whereSql}`, params);
  const dir = f.order === 'asc' ? 'ASC' : 'DESC';
  const { rows } = await client.query(
    `SELECT ${headerSelect('h')} FROM purchase_documents h WHERE ${whereSql}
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

export interface AttachmentRow {
  id: string;
  documentId: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedBy: string;
  createdAt: string;
}

/** D13: live attachments of the given documents (one query), oldest first. */
export async function listAttachments(client: PoolClient, companyId: string, documentIds: string[]): Promise<AttachmentRow[]> {
  if (documentIds.length === 0) return [];
  const { rows } = await client.query<{ id: string; document_id: string; file_name: string; content_type: string; size_bytes: number; uploaded_by: string; created_at: string }>(
    `SELECT id, document_id, file_name, content_type, size_bytes, uploaded_by,
            to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at
       FROM purchase_attachments
      WHERE company_id = $1 AND document_id = ANY($2::uuid[]) AND deleted_at IS NULL
      ORDER BY created_at, id`,
    [companyId, documentIds],
  );
  return rows.map((r) => ({
    id: r.id,
    documentId: r.document_id,
    fileName: r.file_name,
    contentType: r.content_type,
    sizeBytes: r.size_bytes,
    uploadedBy: r.uploaded_by,
    createdAt: r.created_at,
  }));
}

export interface DuplicateBill {
  id: string;
  number: string | null;
  status: PurchaseDocStatus;
}

/**
 * D4: other bills of the supplier with the same supplier bill key in the same supplier-bill financial
 * year (`fyId` null matches a null year). `statuses` picks posted (blocking) or draft (warning).
 */
export async function findDuplicateBills(
  client: PoolClient,
  companyId: string,
  q: { supplierId: string; fyId: string | null; key: string; excludeId: string; statuses: PurchaseDocStatus[] },
): Promise<DuplicateBill[]> {
  const { rows } = await client.query<DuplicateBill>(
    `SELECT id, number, status FROM purchase_documents
      WHERE company_id = $1 AND doc_type = 'purchase_bill' AND supplier_id = $2 AND supplier_bill_key = $3
        AND supplier_bill_fy_id IS NOT DISTINCT FROM $4::uuid AND id <> $5 AND status = ANY($6::purchase_doc_status[])
      ORDER BY created_at, id`,
    [companyId, q.supplierId, q.key, q.fyId, q.excludeId, q.statuses],
  );
  return rows;
}

export interface SupplierBillInUse {
  id: string;
  status: 'draft' | 'posted';
  supplierId: string;
  key: string;
  date: string;
  total: string;
  live: boolean;
}

/** K3: the bills that already carry one of these supplier bill numbers. A cancelled bill can be entered again. */
export async function findBillsByKey(client: PoolClient, companyId: string, keys: string[]): Promise<SupplierBillInUse[]> {
  const { rows } = await client.query<SupplierBillInUse>(
    `SELECT id, status, supplier_id AS "supplierId", supplier_bill_key AS key, supplier_bill_date::text AS date, grand_total::text AS total, true AS live
       FROM purchase_documents
      WHERE company_id = $1 AND doc_type = 'purchase_bill' AND supplier_bill_key = ANY($2::text[]) AND status IN ('draft','posted')`,
    [companyId, keys],
  );
  return rows;
}

/** D8: numbers of the debit notes on a bill that are not discarded or voided (null = still a draft). */
export async function listLiveDebitNoteNumbers(client: PoolClient, companyId: string, billId: string): Promise<Array<string | null>> {
  const { rows } = await client.query<{ number: string | null }>(
    `SELECT number FROM purchase_documents
      WHERE company_id = $1 AND original_bill_id = $2 AND doc_type = 'debit_note' AND status NOT IN ('discarded', 'voided')
      ORDER BY created_at, id`,
    [companyId, billId],
  );
  return rows.map((r) => r.number);
}

/** D12: does the party have any purchase document that is not discarded? */
export async function partyHasDocuments(client: PoolClient, companyId: string, partyId: string): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT 1 FROM purchase_documents WHERE company_id = $1 AND supplier_id = $2 AND status <> 'discarded' LIMIT 1`,
    [companyId, partyId],
  );
  return rows.length > 0;
}

/** Document id -> supplier name, for a batch's history (stock source lookup). */
export async function partyNames(client: PoolClient, companyId: string, ids: string[]): Promise<Map<string, string>> {
  const { rows } = await client.query<{ id: string; name: string }>(`SELECT id, supplier_name AS name FROM purchase_documents WHERE company_id = $1 AND id = ANY($2::uuid[])`, [companyId, ids]);
  return new Map(rows.map((r) => [r.id, r.name]));
}

export async function hasPostedDocuments(client: PoolClient, companyId: string): Promise<boolean> {
  const { rows } = await client.query(`SELECT 1 FROM purchase_documents WHERE company_id = $1 AND status = 'posted' LIMIT 1`, [companyId]);
  return rows.length > 0;
}

/** Document id -> number for the item ledger's label (stock source lookup). */
export async function documentNumbers(client: PoolClient, companyId: string, docType: PurchaseDocType, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const { rows } = await client.query<{ id: string; number: string }>(
    `SELECT id, number FROM purchase_documents WHERE company_id = $1 AND doc_type = $2::purchase_doc_type AND id = ANY($3::uuid[]) AND number IS NOT NULL`,
    [companyId, docType, ids],
  );
  return new Map(rows.map((r) => [r.id, r.number]));
}

/**
 * T-1602 D1: settlement base figures of purchase bills (grand total, and the sum of posted debit notes
 * linked to each). `ids` returns any status; otherwise posted only. Read-only.
 */
export async function listBillSettlementBases(client: PoolClient, companyId: string, f: SettlementBaseFilter): Promise<SettlementBase[]> {
  const args: unknown[] = [companyId];
  const where = [`d.company_id = $1`, `d.doc_type = 'purchase_bill'`];
  if (f.partyId) { args.push(f.partyId); where.push(`d.supplier_id = $${args.length}::uuid`); }
  if (f.ids) { args.push(f.ids); where.push(`d.id = ANY($${args.length}::uuid[])`); }
  else where.push(`d.status = 'posted'`);
  if (f.status) { args.push(f.status); where.push(`d.status = $${args.length}::purchase_doc_status`); }
  const { rows } = await client.query<{ id: string; number: string | null; date: string; due_date: string | null; supplier_id: string; supplier_name: string; status: string; grand_total: string; adjustments: string }>(
    `SELECT d.id, d.number, d.date::text AS date, d.due_date::text AS due_date, d.supplier_id, d.supplier_name, d.status::text AS status,
            d.grand_total::text AS grand_total,
            COALESCE((SELECT sum(c.grand_total) FROM purchase_documents c
                       WHERE c.company_id = d.company_id AND c.original_bill_id = d.id AND c.doc_type = 'debit_note' AND c.status = 'posted'), 0)::text AS adjustments
       FROM purchase_documents d
      WHERE ${where.join(' AND ')}
      ORDER BY d.due_date NULLS LAST, d.date, d.number, d.id
      LIMIT ${SETTLEMENT_BASE_LIMIT} OFFSET ${Number(f.offset ?? 0)}`,
    args,
  );
  return rows.map((r) => ({
    id: r.id, number: r.number, date: r.date, dueDate: r.due_date, partyId: r.supplier_id, partyName: r.supplier_name,
    status: r.status, partyAmount: r.grand_total, adjustments: r.adjustments,
  }));
}

/** T-2003: drafts of these types dated in the range, for the year-end checklist. */
export async function listDraftsInRange(client: PoolClient, companyId: string, docTypes: string[], from: string, to: string): Promise<{ docType: string; id: string }[]> {
  const { rows } = await client.query<{ doc_type: string; id: string }>(
    `SELECT doc_type::text AS doc_type, id FROM purchase_documents
      WHERE company_id = $1 AND status = 'draft' AND doc_type::text = ANY($2::text[]) AND date BETWEEN $3::date AND $4::date`,
    [companyId, docTypes, from, to],
  );
  return rows.map((r) => ({ docType: r.doc_type, id: r.id }));
}

/** The newest posted bills of an item, for one party or for anyone (T-6503). A price of zero, such as a free sample, is no price. */
export async function listPrices(client: PoolClient, companyId: string, itemId: string, partyId: string | null, limit: number): Promise<PriceHistoryRow[]> {
  const { rows } = await client.query<PriceHistoryRow>(
    `SELECT h.id AS "documentId", h.number, h.date::text AS date, h.supplier_id AS "partyId", h.supplier_name AS "partyName", l.quantity::text AS quantity, l.unit, trim_scale(l.unit_factor)::text AS "unitFactor",
            l.rate::text AS rate, l.discount_kind AS "discountKind", l.discount_value::text AS "discountValue", h.prices_include_tax AS "pricesIncludeTax"
       FROM purchase_document_lines l JOIN purchase_documents h ON h.id = l.document_id AND h.company_id = l.company_id
      WHERE l.company_id = $1 AND l.item_id = $2 AND h.doc_type = 'purchase_bill' AND h.status = 'posted' AND l.rate > 0
        AND ($3::uuid IS NULL OR h.supplier_id = $3)
      ORDER BY h.date DESC, h.issued_at DESC, l.line_no LIMIT $4`,
    [companyId, itemId, partyId, limit],
  );
  return rows;
}
