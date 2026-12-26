import type { PoolClient } from 'pg';

/**
 * T-1707 - read-only SQL behind the purchase registers. Purchase owns its tables, so the SQL lives here; the
 * reports module reaches it only through `purchase.reports.service.ts`. Every query filters `company_id` first
 * and every total is a SQL `SUM` over NUMERIC (never a JS float). Dates and numerics are cast to text so the
 * driver never turns them into `Date`/`number`.
 */

export interface RangeArgs {
  companyId: string;
  dateFrom: string;
  dateTo: string;
}

export interface Paging {
  limit: number;
  offset: number;
}

const ZERO = '0';

function statuses(includeVoided: boolean): string[] {
  return includeVoided ? ['posted', 'voided'] : ['posted'];
}

/** Sums of a purchase document's stored amounts, over posted documents only (T-1706 D1). */
const BILL_SUMS = `
            COALESCE(SUM(d.taxable_total) FILTER (WHERE d.status = 'posted'), 0)::text AS taxable,
            COALESCE(SUM(d.cgst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS cgst,
            COALESCE(SUM(d.sgst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS sgst,
            COALESCE(SUM(d.igst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS igst,
            COALESCE(SUM(d.cess_total) FILTER (WHERE d.status = 'posted'), 0)::text AS cess,
            COALESCE(SUM(d.rcm_tax_total) FILTER (WHERE d.status = 'posted'), 0)::text AS rcm_tax,
            COALESCE(SUM(d.itc_total) FILTER (WHERE d.status = 'posted'), 0)::text AS itc,
            COALESCE(SUM(d.cost_tax_total) FILTER (WHERE d.status = 'posted'), 0)::text AS cost_tax,
            COALESCE(SUM(d.round_off) FILTER (WHERE d.status = 'posted'), 0)::text AS round_off,
            COALESCE(SUM(d.grand_total) FILTER (WHERE d.status = 'posted'), 0)::text AS total`;

// ---------------------------------------------------------- purchase register

export interface BillRowRecord {
  id: string;
  number: string | null;
  date: string;
  supplier_id: string;
  supplier_name: string;
  supplier_gstin: string | null;
  supplier_bill_number: string | null;
  supplier_bill_date: string | null;
  tax_regime: 'intra' | 'inter';
  reverse_charge: boolean;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
  rcm_tax: string;
  itc: string;
  cost_tax: string;
  round_off: string;
  total: string;
  status: 'posted' | 'voided';
  voucher_id: string | null;
}

export interface BillFilter extends RangeArgs {
  supplierId: string | undefined;
  includeVoided: boolean;
  groupBy: 'none' | 'month' | 'supplier';
}

const BILL_WHERE = `d.company_id = $1 AND d.doc_type = 'purchase_bill' AND d.status::text = ANY($2::text[])
        AND d.date BETWEEN $3::date AND $4::date
        AND ($5::uuid IS NULL OR d.supplier_id = $5::uuid)`;

const billArgs = (f: BillFilter): unknown[] => [f.companyId, statuses(f.includeVoided), f.dateFrom, f.dateTo, f.supplierId ?? null];

export async function listBills(client: PoolClient, f: BillFilter, paging: Paging): Promise<BillRowRecord[]> {
  const order =
    f.groupBy === 'supplier'
      ? 'd.supplier_name, d.supplier_id, d.date, d.series_seq, d.number, d.id'
      : 'd.date, d.series_seq, d.number, d.id';
  const { rows } = await client.query<BillRowRecord>(
    `SELECT d.id, d.number, d.date::text AS date, d.supplier_id, d.supplier_name, d.supplier_gstin,
            d.supplier_bill_number, d.supplier_bill_date::text AS supplier_bill_date, d.tax_regime::text AS tax_regime,
            EXISTS (SELECT 1 FROM purchase_document_lines l
                     WHERE l.company_id = d.company_id AND l.document_id = d.id AND l.reverse_charge) AS reverse_charge,
            d.taxable_total::text AS taxable, d.cgst_total::text AS cgst, d.sgst_total::text AS sgst,
            d.igst_total::text AS igst, d.cess_total::text AS cess, d.rcm_tax_total::text AS rcm_tax,
            d.itc_total::text AS itc, d.cost_tax_total::text AS cost_tax, d.round_off::text AS round_off,
            d.grand_total::text AS total, d.status::text AS status, d.voucher_id
       FROM purchase_documents d
      WHERE ${BILL_WHERE}
      ORDER BY ${order}
      LIMIT $6 OFFSET $7`,
    [...billArgs(f), paging.limit, paging.offset],
  );
  return rows;
}

export interface BillTotalsRecord {
  count: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
  rcm_tax: string;
  itc: string;
  cost_tax: string;
  round_off: string;
  total: string;
}

const ZERO_BILL_TOTALS: BillTotalsRecord = {
  count: ZERO,
  taxable: ZERO,
  cgst: ZERO,
  sgst: ZERO,
  igst: ZERO,
  cess: ZERO,
  rcm_tax: ZERO,
  itc: ZERO,
  cost_tax: ZERO,
  round_off: ZERO,
  total: ZERO,
};

/** The row count counts every listed row; the sums count posted documents only. */
export async function billTotals(client: PoolClient, f: BillFilter): Promise<BillTotalsRecord> {
  const { rows } = await client.query<BillTotalsRecord>(
    `SELECT COUNT(*)::text AS count, ${BILL_SUMS}
       FROM purchase_documents d
      WHERE ${BILL_WHERE}`,
    billArgs(f),
  );
  return rows[0] ?? ZERO_BILL_TOTALS;
}

export interface BillGroupRecord extends Omit<BillTotalsRecord, 'count'> {
  key: string;
  label: string;
}

/** Subtotals per month or per supplier over the whole filtered range (posted sums only). */
export async function billGroups(client: PoolClient, f: BillFilter): Promise<BillGroupRecord[]> {
  if (f.groupBy === 'none') return [];
  const keyExpr = f.groupBy === 'month' ? `to_char(d.date, 'YYYY-MM')` : 'd.supplier_id::text';
  const labelExpr = f.groupBy === 'month' ? `to_char(d.date, 'YYYY-MM')` : `(array_agg(d.supplier_name ORDER BY d.date DESC, d.id))[1]`;
  const order = f.groupBy === 'month' ? 'key' : 'label, key';
  const { rows } = await client.query<BillGroupRecord>(
    `SELECT ${keyExpr} AS key, ${labelExpr} AS label, ${BILL_SUMS}
       FROM purchase_documents d
      WHERE ${BILL_WHERE}
      GROUP BY 1
      ORDER BY ${order}`,
    billArgs(f),
  );
  return rows;
}

// ------------------------------------------------------ purchase returns register

export interface DebitNoteRowRecord {
  id: string;
  number: string | null;
  date: string;
  supplier_id: string;
  supplier_name: string;
  supplier_gstin: string | null;
  kind: 'return' | 'adjustment' | null;
  original_bill_id: string | null;
  original_bill_number: string | null;
  reason: string | null;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
  itc_reversed: string;
  total: string;
  status: 'posted' | 'voided';
}

export interface DebitNoteFilter extends RangeArgs {
  supplierId: string | undefined;
  kind: 'return' | 'adjustment' | undefined;
  includeVoided: boolean;
}

const NOTE_WHERE = `d.company_id = $1 AND d.doc_type = 'debit_note' AND d.status::text = ANY($2::text[])
        AND d.date BETWEEN $3::date AND $4::date
        AND ($5::uuid IS NULL OR d.supplier_id = $5::uuid)
        AND ($6::text IS NULL OR d.debit_note_kind::text = $6::text)`;

const noteArgs = (f: DebitNoteFilter): unknown[] => [f.companyId, statuses(f.includeVoided), f.dateFrom, f.dateTo, f.supplierId ?? null, f.kind ?? null];

export async function listDebitNotes(client: PoolClient, f: DebitNoteFilter, paging: Paging): Promise<DebitNoteRowRecord[]> {
  const { rows } = await client.query<DebitNoteRowRecord>(
    `SELECT d.id, d.number, d.date::text AS date, d.supplier_id, d.supplier_name, d.supplier_gstin,
            d.debit_note_kind::text AS kind, d.original_bill_id, o.number AS original_bill_number, d.reason,
            d.taxable_total::text AS taxable, d.cgst_total::text AS cgst, d.sgst_total::text AS sgst,
            d.igst_total::text AS igst, d.cess_total::text AS cess, d.itc_total::text AS itc_reversed,
            d.grand_total::text AS total, d.status::text AS status
       FROM purchase_documents d
       LEFT JOIN purchase_documents o ON o.company_id = d.company_id AND o.id = d.original_bill_id
      WHERE ${NOTE_WHERE}
      ORDER BY d.date, d.series_seq, d.number, d.id
      LIMIT $7 OFFSET $8`,
    [...noteArgs(f), paging.limit, paging.offset],
  );
  return rows;
}

export interface DebitNoteTotalsRecord {
  count: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
  itc_reversed: string;
  total: string;
}

export async function debitNoteTotals(client: PoolClient, f: DebitNoteFilter): Promise<DebitNoteTotalsRecord> {
  const { rows } = await client.query<DebitNoteTotalsRecord>(
    `SELECT COUNT(*)::text AS count,
            COALESCE(SUM(d.taxable_total) FILTER (WHERE d.status = 'posted'), 0)::text AS taxable,
            COALESCE(SUM(d.cgst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS cgst,
            COALESCE(SUM(d.sgst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS sgst,
            COALESCE(SUM(d.igst_total) FILTER (WHERE d.status = 'posted'), 0)::text AS igst,
            COALESCE(SUM(d.cess_total) FILTER (WHERE d.status = 'posted'), 0)::text AS cess,
            COALESCE(SUM(d.itc_total) FILTER (WHERE d.status = 'posted'), 0)::text AS itc_reversed,
            COALESCE(SUM(d.grand_total) FILTER (WHERE d.status = 'posted'), 0)::text AS total
       FROM purchase_documents d
      WHERE ${NOTE_WHERE}`,
    noteArgs(f),
  );
  return rows[0] ?? { count: ZERO, taxable: ZERO, cgst: ZERO, sgst: ZERO, igst: ZERO, cess: ZERO, itc_reversed: ZERO, total: ZERO };
}

// ------------------------------------------------------- item-wise purchases

export interface ItemRowRecord {
  item_id: string;
  item_name: string;
  hsn_code: string | null;
  unit: string;
  purchase_qty: string;
  purchase_taxable: string;
  return_qty: string;
  return_taxable: string;
  net_qty: string;
  net_taxable: string;
  tax: string;
  bill_count: string;
}

export interface ItemFilter extends RangeArgs {
  supplierId: string | undefined;
  sort: 'netTaxable' | 'name';
}

/**
 * One row per item. Purchases come from posted bill lines; returns from lines of posted debit notes of kind
 * `return` (an adjustment note is a value correction, not a return of goods). A `value` line has no quantity and
 * adds to the value columns only.
 */
const ITEM_CTE = `
  WITH per_item AS (
    SELECT l.item_id,
           (array_agg(l.item_name ORDER BY d.date DESC, d.id))[1] AS item_name,
           (array_agg(l.hsn_code ORDER BY d.date DESC, d.id))[1] AS hsn_code,
           -- Quantities are in the item's own unit, free goods included, whatever unit a line was typed in.
           COALESCE((array_agg(l.unit ORDER BY d.date DESC, d.id) FILTER (WHERE l.unit_factor = 1))[1], (SELECT i.unit FROM items i WHERE i.company_id = $1 AND i.id = l.item_id)) AS unit,
           COALESCE(SUM(CASE WHEN d.doc_type = 'purchase_bill' AND l.line_kind = 'quantity' THEN COALESCE(l.stock_quantity, 0) END), 0) AS purchase_qty,
           COALESCE(SUM(CASE WHEN d.doc_type = 'purchase_bill' THEN l.taxable_amount END), 0) AS purchase_taxable,
           COALESCE(SUM(CASE WHEN d.doc_type = 'debit_note' AND l.line_kind = 'quantity' THEN COALESCE(l.stock_quantity, 0) END), 0) AS return_qty,
           COALESCE(SUM(CASE WHEN d.doc_type = 'debit_note' THEN l.taxable_amount END), 0) AS return_taxable,
           COALESCE(SUM(CASE WHEN d.doc_type = 'purchase_bill' THEN l.cgst_amount + l.sgst_amount + l.igst_amount + l.cess_amount END), 0) AS purchase_tax,
           COALESCE(SUM(CASE WHEN d.doc_type = 'debit_note' THEN l.cgst_amount + l.sgst_amount + l.igst_amount + l.cess_amount END), 0) AS return_tax,
           COUNT(DISTINCT d.id) FILTER (WHERE d.doc_type = 'purchase_bill') AS bill_count
      FROM purchase_document_lines l
      JOIN purchase_documents d ON d.company_id = l.company_id AND d.id = l.document_id
     WHERE d.company_id = $1 AND d.status = 'posted'
       AND d.date BETWEEN $2::date AND $3::date
       AND (d.doc_type = 'purchase_bill' OR (d.doc_type = 'debit_note' AND d.debit_note_kind = 'return'))
       AND ($4::uuid IS NULL OR d.supplier_id = $4::uuid)
     GROUP BY l.item_id
  )`;

const itemArgs = (f: ItemFilter): unknown[] => [f.companyId, f.dateFrom, f.dateTo, f.supplierId ?? null];

export async function listItems(client: PoolClient, f: ItemFilter, paging: Paging): Promise<ItemRowRecord[]> {
  const order = f.sort === 'name' ? 'item_name, item_id' : '(purchase_taxable - return_taxable) DESC, item_name, item_id';
  const { rows } = await client.query<ItemRowRecord>(
    `${ITEM_CTE}
     SELECT item_id, item_name, hsn_code, unit, purchase_qty::text, purchase_taxable::text, return_qty::text, return_taxable::text,
            (purchase_qty - return_qty)::text AS net_qty, (purchase_taxable - return_taxable)::text AS net_taxable,
            (purchase_tax - return_tax)::text AS tax, bill_count::text
       FROM per_item
      ORDER BY ${order}
      LIMIT $5 OFFSET $6`,
    [...itemArgs(f), paging.limit, paging.offset],
  );
  return rows;
}

export interface ItemTotalsRecord {
  count: string;
  purchase_qty: string;
  purchase_taxable: string;
  return_qty: string;
  return_taxable: string;
  net_qty: string;
  net_taxable: string;
  tax: string;
}

export async function itemTotals(client: PoolClient, f: ItemFilter): Promise<ItemTotalsRecord> {
  const { rows } = await client.query<ItemTotalsRecord>(
    `${ITEM_CTE}
     SELECT COUNT(*)::text AS count, COALESCE(SUM(purchase_qty), 0)::text AS purchase_qty,
            COALESCE(SUM(purchase_taxable), 0)::text AS purchase_taxable,
            COALESCE(SUM(return_qty), 0)::text AS return_qty, COALESCE(SUM(return_taxable), 0)::text AS return_taxable,
            COALESCE(SUM(purchase_qty - return_qty), 0)::text AS net_qty,
            COALESCE(SUM(purchase_taxable - return_taxable), 0)::text AS net_taxable,
            COALESCE(SUM(purchase_tax - return_tax), 0)::text AS tax
       FROM per_item`,
    itemArgs(f),
  );
  return (
    rows[0] ?? {
      count: ZERO,
      purchase_qty: ZERO,
      purchase_taxable: ZERO,
      return_qty: ZERO,
      return_taxable: ZERO,
      net_qty: ZERO,
      net_taxable: ZERO,
      tax: ZERO,
    }
  );
}

// ------------------------------------------------------------ supplier summary

export interface SupplierRowRecord {
  supplier_id: string;
  name: string;
  gstin: string | null;
  bill_count: string;
  taxable: string;
  tax: string;
  itc: string;
  total: string;
  returns_total: string;
  net_total: string;
}

export interface SupplierFilter extends RangeArgs {
  sort: 'netTotal' | 'name';
}

const SUPPLIER_CTE = `
  WITH per_supplier AS (
    SELECT d.supplier_id,
           (array_agg(d.supplier_name ORDER BY d.date DESC, d.id))[1] AS name,
           (array_agg(d.supplier_gstin ORDER BY d.date DESC, d.id))[1] AS gstin,
           COUNT(*) FILTER (WHERE d.doc_type = 'purchase_bill') AS bill_count,
           COALESCE(SUM(d.taxable_total) FILTER (WHERE d.doc_type = 'purchase_bill'), 0) AS taxable,
           COALESCE(SUM(d.cgst_total + d.sgst_total + d.igst_total + d.cess_total) FILTER (WHERE d.doc_type = 'purchase_bill'), 0) AS tax,
           COALESCE(SUM(d.itc_total) FILTER (WHERE d.doc_type = 'purchase_bill'), 0) AS itc,
           COALESCE(SUM(d.grand_total) FILTER (WHERE d.doc_type = 'purchase_bill'), 0) AS total,
           COALESCE(SUM(d.grand_total) FILTER (WHERE d.doc_type = 'debit_note'), 0) AS returns_total
      FROM purchase_documents d
     WHERE d.company_id = $1 AND d.status = 'posted' AND d.doc_type IN ('purchase_bill', 'debit_note')
       AND d.date BETWEEN $2::date AND $3::date
     GROUP BY d.supplier_id
  )`;

export async function listSuppliers(client: PoolClient, f: SupplierFilter, paging: Paging): Promise<SupplierRowRecord[]> {
  const order = f.sort === 'name' ? 'name, supplier_id' : '(total - returns_total) DESC, name, supplier_id';
  const { rows } = await client.query<SupplierRowRecord>(
    `${SUPPLIER_CTE}
     SELECT supplier_id, name, gstin, bill_count::text, taxable::text, tax::text, itc::text, total::text, returns_total::text,
            (total - returns_total)::text AS net_total
       FROM per_supplier
      ORDER BY ${order}
      LIMIT $4 OFFSET $5`,
    [f.companyId, f.dateFrom, f.dateTo, paging.limit, paging.offset],
  );
  return rows;
}

export interface SupplierTotalsRecord {
  count: string;
  bill_count: string;
  taxable: string;
  tax: string;
  itc: string;
  total: string;
  returns_total: string;
  net_total: string;
}

export async function supplierTotals(client: PoolClient, f: SupplierFilter): Promise<SupplierTotalsRecord> {
  const { rows } = await client.query<SupplierTotalsRecord>(
    `${SUPPLIER_CTE}
     SELECT COUNT(*)::text AS count, COALESCE(SUM(bill_count), 0)::text AS bill_count, COALESCE(SUM(taxable), 0)::text AS taxable,
            COALESCE(SUM(tax), 0)::text AS tax, COALESCE(SUM(itc), 0)::text AS itc, COALESCE(SUM(total), 0)::text AS total,
            COALESCE(SUM(returns_total), 0)::text AS returns_total, COALESCE(SUM(total - returns_total), 0)::text AS net_total
       FROM per_supplier`,
    [f.companyId, f.dateFrom, f.dateTo],
  );
  return rows[0] ?? { count: ZERO, bill_count: ZERO, taxable: ZERO, tax: ZERO, itc: ZERO, total: ZERO, returns_total: ZERO, net_total: ZERO };
}

// ------------------------------------------------------------ ageing bases (T-1710)

export const AGEING_PAGE = 5000;

export interface AgeingBaseRecord {
  id: string;
  number: string | null;
  date: string;
  due_date: string | null;
  party_id: string;
  party_name: string;
  status: string;
  total: string;
  adjustments: string;
}

/** One keyset page (ordered by id) of POSTED bills dated on or before `asOf`, with posted debit notes dated on or before it (T-1710 D1/D2). */
export async function listBillsForAgeing(
  client: PoolClient,
  companyId: string,
  asOf: string,
  partyIds: string[] | null,
  afterId: string | null,
): Promise<AgeingBaseRecord[]> {
  const { rows } = await client.query<AgeingBaseRecord>(
    `SELECT d.id, d.number, d.date::text AS date, d.due_date::text AS due_date, d.supplier_id AS party_id, d.supplier_name AS party_name,
            d.status::text AS status, d.grand_total::text AS total,
            COALESCE((SELECT sum(c.grand_total) FROM purchase_documents c
                       WHERE c.company_id = d.company_id AND c.original_bill_id = d.id AND c.doc_type = 'debit_note'
                         AND c.status = 'posted' AND c.date <= $2::date), 0)::text AS adjustments
       FROM purchase_documents d
      WHERE d.company_id = $1 AND d.doc_type = 'purchase_bill' AND d.status = 'posted' AND d.date <= $2::date
        AND ($3::uuid[] IS NULL OR d.supplier_id = ANY($3::uuid[])) AND ($4::uuid IS NULL OR d.id > $4::uuid)
      ORDER BY d.id
      LIMIT ${AGEING_PAGE}`,
    [companyId, asOf, partyIds, afterId],
  );
  return rows;
}

/** What each purchase ledger spent on each item: posted bills less debit notes, with the tax that could not be claimed back. */
export async function amountsByLedgerAndItem(client: PoolClient, f: { companyId: string; dateFrom: string; dateTo: string }): Promise<{ ledgerId: string; itemId: string | null; amount: string }[]> {
  const { rows } = await client.query<{ ledgerId: string; itemId: string | null; amount: string }>(
    `SELECT d.purchase_ledger_id AS "ledgerId", l.item_id AS "itemId",
            sum(CASE WHEN d.doc_type = 'debit_note' THEN -(l.taxable_amount + l.cost_tax_amount) ELSE l.taxable_amount + l.cost_tax_amount END)::text AS amount
       FROM purchase_documents d JOIN purchase_document_lines l ON l.company_id = d.company_id AND l.document_id = d.id
      WHERE d.company_id = $1 AND d.status = 'posted' AND d.doc_type IN ('purchase_bill', 'debit_note') AND d.purchase_ledger_id IS NOT NULL AND d.date BETWEEN $2::date AND $3::date
      GROUP BY 1, 2`,
    [f.companyId, f.dateFrom, f.dateTo],
  );
  return rows;
}

/** T-6703: posted debit notes against a bill, one row each, dated on or before `asOf`. */
export async function listDebitNoteEvents(client: PoolClient, companyId: string, asOf: string): Promise<{ targetId: string; date: string; amount: string }[]> {
  const { rows } = await client.query<{ target_id: string; d: string; amount: string }>(
    `SELECT original_bill_id AS target_id, date::text AS d, grand_total::text AS amount
       FROM purchase_documents
      WHERE company_id = $1 AND doc_type = 'debit_note' AND status = 'posted' AND original_bill_id IS NOT NULL AND date <= $2::date`,
    [companyId, asOf],
  );
  return rows.map((r) => ({ targetId: r.target_id, date: r.d, amount: r.amount }));
}
