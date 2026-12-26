import type { PosItem, PosMethod, PosReport, PosSaleListQuery, PosShiftListQuery } from '@books/shared';

import { likeTerm, many, one, pageQuery, type ModuleCtx } from '../../common/module-kit.js';

type Db = Pick<ModuleCtx, 'client' | 'companyId'>;

// ------------------------------------------------------------------ settings

export interface SettingsRecord {
  id: string;
  walkInPartyId: string | null;
  cashLedgerId: string | null;
  upiLedgerId: string | null;
  cardLedgerId: string | null;
  maxDiscountPercent: string | null;
  receiptNote: string | null;
}
export const findSettings = (db: Db) =>
  one<SettingsRecord>(
    db,
    `SELECT id, walk_in_party_id AS "walkInPartyId", cash_ledger_id AS "cashLedgerId", upi_ledger_id AS "upiLedgerId", card_ledger_id AS "cardLedgerId",
            trim_scale(max_discount_percent)::text AS "maxDiscountPercent", receipt_note AS "receiptNote"
       FROM pos_settings WHERE company_id = $1`,
    [db.companyId],
  );
export const findPartyNamed = (db: Db, name: string) =>
  one<{ id: string }>(db, `SELECT id FROM parties WHERE company_id = $1 AND lower(name) = lower($2) AND party_type IN ('customer', 'both') AND status = 'active' LIMIT 1`, [db.companyId, name]);

// ------------------------------------------------------------------ items

/** Active items by name or code, the exact code first. A code is what a barcode scanner types. */
export const listItems = (db: Db, search: string | undefined, itemId: string | null = null) =>
  many<PosItem & { exact: boolean }>(
    db,
    `SELECT i.id, i.name, i.code, i.unit, trim_scale(i.sale_rate)::text AS rate, trim_scale(r.rate)::text AS "taxRate", i.tracking, COALESCE(lower(i.code) = lower($3), false) AS exact
       FROM items i LEFT JOIN tax_rates r ON r.company_id = i.company_id AND r.id = i.tax_rate_id
      WHERE i.company_id = $1 AND i.status = 'active' AND ($2::text IS NULL OR i.name ILIKE $2 OR i.code ILIKE $2 OR i.alias ILIKE $2) AND ($4::uuid IS NULL OR i.id = $4)
      ORDER BY exact DESC, i.name LIMIT 24`,
    [db.companyId, likeTerm(search), search ?? null, itemId],
  );

// ------------------------------------------------------------------ shifts

export interface ShiftRecord {
  id: string;
  code: string;
  userId: string;
  userName: string;
  cashLedgerId: string;
  openedAt: Date;
  closedAt: Date | null;
  openingCash: string;
  expectedCash: string | null;
  countedCash: string | null;
  note: string | null;
  settleReason: string | null;
  settledAt: Date | null;
  voucherId: string | null;
}
const SHIFT = `SELECT s.id, s.code, s.user_id AS "userId", u.full_name AS "userName", s.cash_ledger_id AS "cashLedgerId", s.opened_at AS "openedAt", s.closed_at AS "closedAt",
    s.opening_cash::text AS "openingCash", s.expected_cash::text AS "expectedCash", s.counted_cash::text AS "countedCash", s.note, s.settle_reason AS "settleReason",
    s.settled_at AS "settledAt", s.voucher_id AS "voucherId", count(*) OVER () AS total_rows
  FROM pos_shifts s JOIN users u ON u.id = s.user_id WHERE s.company_id = $1`;
export const findShift = (db: Db, id: string) => one<ShiftRecord>(db, `${SHIFT} AND s.id = $2`, [db.companyId, id]);
export const findOpenShift = (db: Db, userId: string) => one<ShiftRecord>(db, `${SHIFT} AND s.user_id = $2 AND s.closed_at IS NULL`, [db.companyId, userId]);
/** `userId` null = everyone's. */
export const listShifts = <T>(db: Db, q: PosShiftListQuery, userId: string | null, map: (r: ShiftRecord) => T) =>
  pageQuery<ShiftRecord, T>(
    db,
    q,
    `${SHIFT} AND ($2::uuid IS NULL OR s.user_id = $2) AND ($3::text IS NULL OR s.code ILIKE $3 OR u.full_name ILIKE $3)
       AND ($4 = 'all' OR ($4 = 'open' AND s.closed_at IS NULL) OR ($4 = 'differences' AND s.counted_cash <> s.expected_cash AND s.settled_at IS NULL))
     ORDER BY s.opened_at DESC, s.id`,
    [db.companyId, userId, likeTerm(q.search), q.show],
    map,
  );

/** Sales less returns by way of paying. A receipt undone later, here or in Banking, no longer counts. */
export const shiftTotals = (db: Db, shiftId: string) =>
  many<{ method: PosMethod; amount: string }>(
    db,
    `SELECT t.method, sum(CASE s.kind WHEN 'sale' THEN t.amount ELSE -t.amount END)::numeric(18,2)::text AS amount
       FROM pos_tenders t JOIN pos_sales s ON s.company_id = t.company_id AND s.id = t.sale_id
       JOIN banking_documents b ON b.company_id = t.company_id AND b.id = t.banking_document_id AND b.status = 'posted'
      WHERE t.company_id = $1 AND s.shift_id = $2 GROUP BY t.method ORDER BY t.method`,
    [db.companyId, shiftId],
  );
export const shiftCounts = (db: Db, shiftId: string) =>
  one<{ sales: number; returns: number }>(
    db,
    `SELECT count(*) FILTER (WHERE s.kind = 'sale')::int AS sales, count(*) FILTER (WHERE s.kind = 'return')::int AS returns
       FROM pos_sales s JOIN sales_documents d ON d.company_id = s.company_id AND d.id = s.document_id AND d.status = 'posted'
      WHERE s.company_id = $1 AND s.shift_id = $2`,
    [db.companyId, shiftId],
  );
export interface CashMoveRecord {
  id: string;
  direction: 'in' | 'out';
  ledger: string;
  amount: string;
  note: string | null;
  at: Date;
  voucherId: string;
}
export const listCashMoves = (db: Db, shiftId: string) =>
  many<CashMoveRecord>(
    db,
    `SELECT m.id, m.direction, l.name AS ledger, m.amount::text AS amount, m.note, m.created_at AS at, m.voucher_id AS "voucherId"
       FROM pos_cash_moves m JOIN ledgers l ON l.company_id = m.company_id AND l.id = m.ledger_id WHERE m.company_id = $1 AND m.shift_id = $2 ORDER BY m.created_at`,
    [db.companyId, shiftId],
  );

// ------------------------------------------------------------------ sales

export interface SaleRecord {
  id: string;
  kind: 'sale' | 'return';
  shiftId: string;
  shiftOpen: boolean;
  documentId: string;
  number: string;
  at: Date;
  customer: string;
  person: string;
  total: string;
  methods: PosMethod[];
  undone: boolean;
  originalId: string | null;
  originalNumber: string | null;
  cashReceived: string | null;
  change: string;
  onAccount: string;
}
const SALE = `SELECT s.id, s.kind, s.shift_id AS "shiftId", (h.closed_at IS NULL) AS "shiftOpen", s.document_id AS "documentId", d.number, s.created_at AS at, d.customer_name AS customer, u.full_name AS person,
    d.grand_total::text AS total, ARRAY(SELECT DISTINCT t.method FROM pos_tenders t WHERE t.company_id = s.company_id AND t.sale_id = s.id ORDER BY 1) AS methods,
    (d.status <> 'posted') AS undone, s.original_id AS "originalId", od.number AS "originalNumber", s.cash_received::text AS "cashReceived", s.change_given::text AS change, s.on_account::text AS "onAccount",
    count(*) OVER () AS total_rows
  FROM pos_sales s
  JOIN pos_shifts h ON h.company_id = s.company_id AND h.id = s.shift_id
  JOIN sales_documents d ON d.company_id = s.company_id AND d.id = s.document_id
  JOIN users u ON u.id = s.created_by
  LEFT JOIN pos_sales o ON o.company_id = s.company_id AND o.id = s.original_id
  LEFT JOIN sales_documents od ON od.company_id = o.company_id AND od.id = o.document_id
  WHERE s.company_id = $1`;
export const findSale = (db: Db, id: string) => one<SaleRecord>(db, `${SALE} AND s.id = $2`, [db.companyId, id]);
export const findSaleByRef = (db: Db, ref: string) => one<SaleRecord>(db, `${SALE} AND s.client_ref = $2`, [db.companyId, ref]);
export const listSales = <T>(db: Db, q: PosSaleListQuery, map: (r: SaleRecord) => T) =>
  pageQuery<SaleRecord, T>(
    db,
    q,
    `${SALE} AND ($2::text IS NULL OR d.number ILIKE $2 OR d.customer_name ILIKE $2) AND ($3::uuid IS NULL OR s.shift_id = $3) AND ($4 = 'all' OR s.kind = $4) ORDER BY s.created_at DESC, s.id`,
    [db.companyId, likeTerm(q.search), q.shiftId ?? null, q.kind],
    map,
  );
export const listTenders = (db: Db, saleId: string) =>
  many<{ method: PosMethod; amount: string; reference: string | null; documentId: string; version: number; live: boolean }>(
    db,
    `SELECT t.method, t.amount::text AS amount, t.reference, t.banking_document_id AS "documentId", b.version, (b.status = 'posted') AS live
       FROM pos_tenders t JOIN banking_documents b ON b.company_id = t.company_id AND b.id = t.banking_document_id
      WHERE t.company_id = $1 AND t.sale_id = $2 ORDER BY t.method, t.created_at, t.id`,
    [db.companyId, saleId],
  );

// ------------------------------------------------------------------ report

const LIVE = `FROM pos_sales s JOIN sales_documents d ON d.company_id = s.company_id AND d.id = s.document_id AND d.status = 'posted' WHERE s.company_id = $1 AND s.sold_on BETWEEN $2 AND $3`;
const SIGN = `(CASE s.kind WHEN 'sale' THEN 1 ELSE -1 END)`;
export async function report(db: Db, from: string, to: string): Promise<PosReport> {
  const p = [db.companyId, from, to];
  const head = await one<Pick<PosReport, 'sales' | 'salesTotal' | 'returns' | 'returnsTotal' | 'onAccount'>>(
    db,
    `SELECT count(*) FILTER (WHERE s.kind = 'sale')::int AS sales, COALESCE(sum(d.grand_total) FILTER (WHERE s.kind = 'sale'), 0)::numeric(18,2)::text AS "salesTotal",
            count(*) FILTER (WHERE s.kind = 'return')::int AS returns, COALESCE(sum(d.grand_total) FILTER (WHERE s.kind = 'return'), 0)::numeric(18,2)::text AS "returnsTotal",
            COALESCE(sum(s.on_account), 0)::numeric(18,2)::text AS "onAccount" ${LIVE}`,
    p,
  );
  const byMethod = await many<PosReport['byMethod'][number]>(
    db,
    `SELECT t.method, sum(t.amount * ${SIGN})::numeric(18,2)::text AS amount
       FROM pos_tenders t JOIN pos_sales s ON s.company_id = t.company_id AND s.id = t.sale_id
       JOIN banking_documents b ON b.company_id = t.company_id AND b.id = t.banking_document_id AND b.status = 'posted'
      WHERE t.company_id = $1 AND s.sold_on BETWEEN $2 AND $3 GROUP BY t.method ORDER BY t.method`,
    p,
  );
  const people = await many<{ id: string; name: string; sales: number; total: string }>(
    db,
    `SELECT u.id, u.full_name AS name, x.sales, x.total FROM (
       SELECT s.created_by, count(*) FILTER (WHERE s.kind = 'sale')::int AS sales, sum(d.grand_total * ${SIGN})::numeric(18,2)::text AS total ${LIVE} GROUP BY s.created_by
     ) x JOIN users u ON u.id = x.created_by ORDER BY x.total::numeric DESC`,
    p,
  );
  const items = await many<{ id: string; name: string; unit: string; quantity: string; total: string }>(
    db,
    `SELECT l.item_id AS id, max(l.item_name) AS name, max(l.unit) AS unit, trim_scale(sum(l.stock_quantity * x.sign))::text AS quantity, sum(l.line_total * x.sign)::numeric(18,2)::text AS total
       FROM (SELECT s.document_id, ${SIGN} AS sign ${LIVE}) x JOIN sales_document_lines l ON l.company_id = $1 AND l.document_id = x.document_id
      GROUP BY l.item_id ORDER BY sum(l.line_total * x.sign) DESC LIMIT 20`,
    p,
  );
  const open = await one<{ count: number; total: string }>(
    db,
    `SELECT count(*)::int AS count, COALESCE(sum(counted_cash - expected_cash), 0)::numeric(18,2)::text AS total FROM pos_shifts WHERE company_id = $1 AND counted_cash <> expected_cash AND settled_at IS NULL`,
    [db.companyId],
  );
  return {
    ...head!,
    byMethod,
    byPerson: people.map(({ id, name, ...r }) => ({ person: { id, name }, ...r })),
    topItems: items.map(({ id, name, ...r }) => ({ item: { id, name }, ...r })),
    openDifferences: open!,
  };
}
