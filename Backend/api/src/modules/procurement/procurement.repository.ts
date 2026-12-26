import type { BillMatchQuery, GoodsReceiptView, LotPickView, OpenOrderQuery, ProcurementSettings, RecordListQuery, RequisitionListQuery, RequisitionStatus, SupplierScoreQuery } from '@books/shared';

import { likeTerm, many, one, pageQuery, type ModuleCtx } from '../../common/module-kit.js';

/**
 * Procurement data access. Every query filters `company_id`. Orders and bills stay purchase's documents: they are read
 * here to work out what is still to come, but written only through purchase's own services.
 */
type Db = Pick<ModuleCtx, 'client' | 'companyId'>;
const qty = (sql: string, as: string) => `trim_scale(${sql})::text AS "${as}"`;
const LIVE = `NOT IN ('discarded', 'voided')`;

// ------------------------------------------------------------------ requests to buy

export interface RequisitionRecord {
  id: string;
  code: string;
  title: string;
  status: RequisitionStatus;
  requestedById: string;
  requestedByName: string;
  neededBy: string | null;
  notes: string | null;
  estimate: string;
  decidedBy: string | null;
  decidedAt: Date | null;
  decisionReason: string | null;
  createdAt: Date;
  version: number;
}
const REQUISITION = `SELECT r.*, count(*) OVER () AS total_rows FROM (
  SELECT q.id, q.code, q.title, q.requested_by AS "requestedById", u.full_name AS "requestedByName", q.needed_by::text AS "neededBy", q.notes, q.decision_reason AS "decisionReason",
      d.full_name AS "decidedBy", q.decided_at AS "decidedAt", q.created_at AS "createdAt", q.version, l.estimate,
      CASE WHEN q.status = 'approved' AND l.open = 0 THEN 'ordered' ELSE q.status END AS status
    FROM purchase_requisitions q JOIN users u ON u.id = q.requested_by LEFT JOIN users d ON d.id = q.decided_by,
      LATERAL (SELECT COALESCE(sum(round(x.quantity * COALESCE(x.rate, 0), 2)), 0)::numeric(18,2)::text AS estimate, count(*) FILTER (WHERE o.id IS NULL) AS open
        FROM purchase_requisition_lines x LEFT JOIN purchase_documents o ON o.company_id = x.company_id AND o.id = x.order_id AND o.status ${LIVE}
        WHERE x.company_id = q.company_id AND x.requisition_id = q.id) l
   WHERE q.company_id = $1) r`;
export const listRequisitions = (db: Db, q: RequisitionListQuery) =>
  pageQuery<RequisitionRecord, RequisitionRecord>(
    db,
    q,
    `${REQUISITION} WHERE ($2 = 'all' OR r.status = $2) AND ($3::text IS NULL OR r.title ILIKE $3 OR r.code ILIKE $3 OR r."requestedByName" ILIKE $3) ORDER BY r."createdAt" DESC, r.id`,
    [db.companyId, q.status, likeTerm(q.search)],
    (r) => r,
  );
export const findRequisition = (db: Db, id: string) => one<RequisitionRecord>(db, `${REQUISITION} WHERE r.id = $2`, [db.companyId, id]);

export interface RequisitionLineRecord {
  id: string;
  itemId: string;
  itemName: string;
  unit: string;
  quantity: string;
  rate: string | null;
  note: string | null;
  orderId: string | null;
  orderNumber: string | null;
}
export const listRequisitionLines = (db: Db, id: string) =>
  many<RequisitionLineRecord>(
    db,
    `SELECT l.id, l.item_id AS "itemId", i.name AS "itemName", i.unit, ${qty('l.quantity', 'quantity')}, ${qty('l.rate', 'rate')}, l.note, o.id AS "orderId", o.number AS "orderNumber"
       FROM purchase_requisition_lines l JOIN items i ON i.company_id = l.company_id AND i.id = l.item_id
       LEFT JOIN purchase_documents o ON o.company_id = l.company_id AND o.id = l.order_id AND o.status ${LIVE}
      WHERE l.company_id = $1 AND l.requisition_id = $2 ORDER BY l.line_no`,
    [db.companyId, id],
  );
export const removeRequisitionLines = (db: Db, id: string) => many(db, `DELETE FROM purchase_requisition_lines WHERE company_id = $1 AND requisition_id = $2`, [db.companyId, id]);
export const setLinesOrder = (db: Db, lineIds: string[], orderId: string) =>
  many(db, `UPDATE purchase_requisition_lines SET order_id = $3, updated_at = now() WHERE company_id = $1 AND id = ANY($2::uuid[])`, [db.companyId, lineIds, orderId]);

// ------------------------------------------------------------------ orders and goods received

/** Accepted (received less rejected) quantity of an order line over receipts that stand. */
const ACCEPTED = `(SELECT COALESCE(sum(g.received - g.rejected), 0) FROM goods_receipt_lines g JOIN goods_receipts r ON r.company_id = g.company_id AND r.id = g.receipt_id AND r.status = 'posted'
  WHERE g.company_id = l.company_id AND g.order_line_id = l.id)`;
const FREE_CAME = ACCEPTED.replace('g.received - g.rejected', 'g.free_quantity');
const BILLED = `(SELECT COALESCE(sum(b.quantity), 0) FROM purchase_document_lines b JOIN purchase_documents d ON d.company_id = b.company_id AND d.id = b.document_id AND d.status ${LIVE}
  WHERE b.company_id = l.company_id AND b.source_line_id = l.id)`;

export interface OrderRecord {
  id: string;
  number: string;
  date: string;
  supplierId: string;
  supplierName: string;
  expectedOn: string | null;
  godownId: string | null;
  closed: boolean;
  issued: boolean;
  daysLate: number;
  receivedPercent: string;
  toCome: boolean;
  toBill: boolean;
}
const ORDERS = `SELECT o.*, count(*) OVER () AS total_rows FROM (
  SELECT h.id, COALESCE(h.number, '') AS number, h.date::text AS date, h.supplier_id AS "supplierId", h.supplier_name AS "supplierName", h.expected_date::text AS "expectedOn", h.godown_id AS "godownId",
      h.closed_at IS NOT NULL AS closed, h.status = 'issued' AS issued, s."toCome", s."toBill", s."receivedPercent",
      CASE WHEN s."toCome" AND h.expected_date < $2::date THEN $2::date - h.expected_date ELSE 0 END AS "daysLate"
    FROM purchase_documents h,
      LATERAL (SELECT COALESCE(bool_or(x.accepted < x.quantity), false) AS "toCome", COALESCE(bool_or(x.accepted > x.billed), false) AS "toBill",
          COALESCE(round(100 * sum(LEAST(x.accepted, x.quantity)) / NULLIF(sum(x.quantity), 0), 0), 0)::text AS "receivedPercent"
        FROM (SELECT l.quantity, ${ACCEPTED} AS accepted, ${BILLED} AS billed FROM purchase_document_lines l
               WHERE l.company_id = h.company_id AND l.document_id = h.id AND l.item_type = 'goods' AND l.quantity IS NOT NULL) x) s
   WHERE h.company_id = $1 AND h.doc_type = 'purchase_order') o`;
/** Open orders goods are still coming on, and any order with goods received but not billed. */
export const listOpenOrders = (db: Db, q: OpenOrderQuery, today: string) =>
  pageQuery<OrderRecord, OrderRecord>(
    db,
    q,
    `${ORDERS} WHERE o.issued AND ((o."toCome" AND NOT o.closed) OR o."toBill") AND ($3 = 'open' OR (o."daysLate" > 0 AND NOT o.closed))
       AND ($4::text IS NULL OR o.number ILIKE $4 OR o."supplierName" ILIKE $4) ORDER BY o."expectedOn" NULLS LAST, o.date, o.id`,
    [db.companyId, today, q.show, likeTerm(q.search)],
    (r) => r,
  );
export const findOrder = (db: Db, id: string, today: string) => one<OrderRecord>(db, `${ORDERS} WHERE o.id = $3`, [db.companyId, today, id]);

export interface OrderLineRecord {
  id: string;
  itemId: string;
  itemName: string;
  unit: string;
  ordered: string;
  accepted: string;
  billed: string;
  godownId: string | null;
  unitFactor: string;
  /** Free goods on the order, and how many of them came with receipts that stand. */
  free: string;
  freeCame: string;
  unitCost: string;
}
export const listOrderLines = (db: Db, orderId: string) =>
  many<OrderLineRecord>(
    db,
    `SELECT l.id, l.item_id AS "itemId", l.item_name AS "itemName", l.unit, ${qty('l.quantity', 'ordered')}, ${qty(ACCEPTED, 'accepted')}, ${qty(BILLED, 'billed')}, l.godown_id AS "godownId",
        ${qty('l.unit_factor', 'unitFactor')}, ${qty('l.free_quantity', 'free')}, ${qty(FREE_CAME, 'freeCame')},
        COALESCE(l.stock_unit_cost, round(l.taxable_amount / l.stock_quantity, 4))::text AS "unitCost"
       FROM purchase_document_lines l WHERE l.company_id = $1 AND l.document_id = $2 AND l.item_type = 'goods' AND l.quantity IS NOT NULL ORDER BY l.line_no`,
    [db.companyId, orderId],
  );
/** Whether a posted bill of this order brought goods into stock itself. */
export const billedIntoStock = async (db: Db, orderId: string): Promise<boolean> =>
  (await one(
    db,
    `SELECT 1 FROM purchase_document_lines b JOIN stock_movements m ON m.company_id = b.company_id AND m.source_type = 'purchase_bill' AND m.source_line_id = b.id AND m.voided_at IS NULL
      WHERE b.company_id = $1 AND b.source_document_id = $2 LIMIT 1`,
    [db.companyId, orderId],
  )) !== null;
export const activeReceiptOrders = async (db: Db, orderIds: string[]): Promise<string[]> =>
  (await many<{ id: string }>(db, `SELECT order_id AS id FROM receipt_orders WHERE company_id = $1 AND order_id = ANY($2::uuid[]) AND active`, [db.companyId, orderIds])).map((r) => r.id);
export const setReceiptOrder = (db: Db, orderId: string, active: boolean, userId: string) =>
  many(
    db,
    `INSERT INTO receipt_orders (company_id, order_id, active, created_by, updated_by) VALUES ($1, $2, $3, $4, $4)
     ON CONFLICT (company_id, order_id) DO UPDATE SET active = EXCLUDED.active, updated_by = EXCLUDED.updated_by, updated_at = now(), version = receipt_orders.version + 1`,
    [db.companyId, orderId, active, userId],
  );
export const hasReceipts = async (db: Db, orderId: string): Promise<boolean> =>
  (await one(db, `SELECT 1 FROM goods_receipts WHERE company_id = $1 AND order_id = $2 AND status = 'posted' LIMIT 1`, [db.companyId, orderId])) !== null;

export interface ReceiptRecord extends Omit<GoodsReceiptView, 'order' | 'supplier'> {
  orderId: string;
  orderNumber: string;
  supplierId: string;
  supplierName: string;
  godownId: string | null;
  godownName: string | null;
  notes: string | null;
  voidReason: string | null;
}
const RECEIPT = `SELECT r.id, r.code, r.received_on::text AS date, r.order_id AS "orderId", COALESCE(h.number, '') AS "orderNumber", h.supplier_id AS "supplierId", h.supplier_name AS "supplierName",
    r.delivery_note AS "deliveryNote", r.godown_id AS "godownId", w.name AS "godownName", r.notes, r.status, r.void_reason AS "voidReason", r.version, count(*) OVER () AS total_rows,
    EXISTS (SELECT 1 FROM goods_receipt_lines g WHERE g.company_id = r.company_id AND g.receipt_id = r.id AND g.rejected > 0) AS rejected
  FROM goods_receipts r JOIN purchase_documents h ON h.company_id = r.company_id AND h.id = r.order_id LEFT JOIN godowns w ON w.company_id = r.company_id AND w.id = r.godown_id
 WHERE r.company_id = $1`;
export const listReceipts = (db: Db, q: RecordListQuery) =>
  pageQuery<ReceiptRecord, ReceiptRecord>(
    db,
    q,
    `${RECEIPT} AND ($2::text IS NULL OR r.code ILIKE $2 OR h.number ILIKE $2 OR h.supplier_name ILIKE $2 OR r.delivery_note ILIKE $2) ORDER BY r.received_on DESC, r.code DESC`,
    [db.companyId, likeTerm(q.search)],
    (r) => r,
  );
export const findReceipt = (db: Db, id: string) => one<ReceiptRecord>(db, `${RECEIPT} AND r.id = $2`, [db.companyId, id]);
export interface ReceiptLineRecord {
  id: string;
  itemId: string;
  itemName: string;
  unit: string;
  received: string;
  rejected: string;
  free: string;
  reason: string | null;
  lots: LotPickView[];
}
export const listReceiptLines = (db: Db, id: string) =>
  many<ReceiptLineRecord>(
    db,
    `SELECT g.id, l.item_id AS "itemId", l.item_name AS "itemName", l.unit, ${qty('g.received', 'received')}, ${qty('g.rejected', 'rejected')}, ${qty('g.free_quantity', 'free')}, g.reason, g.lots
       FROM goods_receipt_lines g JOIN purchase_document_lines l ON l.company_id = g.company_id AND l.id = g.order_line_id WHERE g.company_id = $1 AND g.receipt_id = $2 ORDER BY l.line_no`,
    [db.companyId, id],
  );
export async function receiptSuppliers(client: ModuleCtx['client'], companyId: string, ids: string[]): Promise<Map<string, string>> {
  const rows = await many<{ id: string; name: string }>(
    { client },
    `SELECT r.id, h.supplier_name AS name FROM goods_receipts r JOIN purchase_documents h ON h.company_id = r.company_id AND h.id = r.order_id WHERE r.company_id = $1 AND r.id = ANY($2::uuid[])`,
    [companyId, ids],
  );
  return new Map(rows.map((r) => [r.id, r.name]));
}
export async function receiptNumbers(client: ModuleCtx['client'], companyId: string, ids: string[]): Promise<Map<string, string>> {
  const rows = await many<{ id: string; code: string }>({ client }, `SELECT id, code FROM goods_receipts WHERE company_id = $1 AND id = ANY($2::uuid[])`, [companyId, ids]);
  return new Map(rows.map((r) => [r.id, r.code]));
}

// ------------------------------------------------------------------ bills against order and receipt

export interface MatchRecord {
  id: string;
  number: string | null;
  supplierBillNumber: string | null;
  date: string;
  supplierId: string;
  supplierName: string;
  total: string;
  posted: boolean;
  signature: string;
  acceptedReason: string | null;
  different: boolean;
  lines: Array<{ id: string; itemId: string; itemName: string; ordered: string; accepted: string; billed: string; orderRate: string; billRate: string; notReceived: boolean; overOrdered: boolean; rate: boolean }>;
}
/**
 * Each bill line taken from an order: what was ordered, accepted, and billed so far (this bill and those already posted).
 * A difference counts once it passes the company's tolerance. Services are never received, so only their quantity and rate count.
 */
const MATCH = `WITH tol AS (SELECT $2::numeric / 100 AS q, $3::numeric / 100 AS r),
  x AS (SELECT b.document_id, b.id, b.line_no, b.item_id, b.item_name, b.quantity, l.quantity AS ordered, l.item_type, b.taxable_amount AS taxable, b.source_line_id,
      ${ACCEPTED} AS accepted, round(l.taxable_amount / NULLIF(l.quantity, 0), 4) AS order_rate, round(b.taxable_amount / NULLIF(b.quantity, 0), 4) AS bill_rate,
      sum(b.quantity) OVER (PARTITION BY b.document_id, b.source_line_id) + (SELECT COALESCE(sum(o.quantity), 0) FROM purchase_document_lines o
        JOIN purchase_documents d ON d.company_id = o.company_id AND d.id = o.document_id AND d.status = 'posted' AND d.doc_type = 'purchase_bill'
        WHERE o.company_id = b.company_id AND o.source_line_id = b.source_line_id AND o.document_id <> b.document_id) AS billed
    FROM purchase_document_lines b JOIN purchase_document_lines l ON l.company_id = b.company_id AND l.id = b.source_line_id
    JOIN purchase_documents h ON h.company_id = b.company_id AND h.id = b.document_id AND h.doc_type = 'purchase_bill' AND h.status ${LIVE}
    WHERE b.company_id = $1 AND b.quantity IS NOT NULL AND ($4::uuid IS NULL OR b.document_id = $4)),
  y AS (SELECT x.*, x.item_type = 'goods' AND x.billed > x.accepted * (1 + tol.q) AS not_received, x.billed > x.ordered * (1 + tol.q) AS over_ordered,
      COALESCE(abs(x.bill_rate - x.order_rate) > x.order_rate * tol.r + 0.005, false) AS rate FROM x, tol),
  m AS (SELECT y.document_id, bool_or(y.not_received OR y.over_ordered OR y.rate) AS different, md5(string_agg(y.source_line_id::text || ':' || y.quantity || ':' || y.taxable, ',' ORDER BY y.line_no)) AS signature,
      jsonb_agg(jsonb_build_object('id', y.id, 'itemId', y.item_id, 'itemName', y.item_name, 'ordered', trim_scale(y.ordered)::text, 'accepted', trim_scale(y.accepted)::text, 'billed', trim_scale(y.billed)::text,
        'orderRate', y.order_rate::numeric(18,2)::text, 'billRate', y.bill_rate::numeric(18,2)::text, 'notReceived', y.not_received, 'overOrdered', y.over_ordered, 'rate', y.rate) ORDER BY y.line_no) AS lines
    FROM y GROUP BY y.document_id)
  SELECT h.id, h.number, h.supplier_bill_number AS "supplierBillNumber", h.date::text AS date, h.supplier_id AS "supplierId", h.supplier_name AS "supplierName", h.grand_total::text AS total, h.status = 'posted' AS posted,
      m.signature, m.different, a.reason AS "acceptedReason", m.lines, count(*) OVER () AS total_rows
    FROM m JOIN purchase_documents h ON h.id = m.document_id LEFT JOIN bill_match_acceptances a ON a.company_id = h.company_id AND a.bill_id = h.id AND a.signature = m.signature
   WHERE h.company_id = $1`;
const tolerances = (s: ProcurementSettings) => [s.quantityTolerance, s.rateTolerance];
export const listMatches = (db: Db, s: ProcurementSettings, q: BillMatchQuery) =>
  pageQuery<MatchRecord, MatchRecord>(
    db,
    q,
    `${MATCH} AND ($5 = 'all' OR (m.different AND a.id IS NULL)) AND ($6::text IS NULL OR h.number ILIKE $6 OR h.supplier_bill_number ILIKE $6 OR h.supplier_name ILIKE $6) ORDER BY h.date DESC, h.id`,
    [db.companyId, ...tolerances(s), null, q.show, likeTerm(q.search)],
    (r) => r,
  );
export const findMatch = (db: Db, s: ProcurementSettings, billId: string) => one<MatchRecord>(db, MATCH, [db.companyId, ...tolerances(s), billId]);
export const saveAcceptance = (db: Db, billId: string, signature: string, reason: string, userId: string) =>
  many(
    db,
    `INSERT INTO bill_match_acceptances (company_id, bill_id, signature, reason, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $5)
     ON CONFLICT (company_id, bill_id) DO UPDATE SET signature = EXCLUDED.signature, reason = EXCLUDED.reason, updated_by = EXCLUDED.updated_by, updated_at = now(), version = bill_match_acceptances.version + 1`,
    [db.companyId, billId, signature, reason, userId],
  );

// ------------------------------------------------------------------ suppliers and settings

export interface ScoreRecord {
  supplierId: string;
  supplierName: string;
  receipts: number;
  onTimePercent: string | null;
  rejectedPercent: string;
}
export const supplierScores = (db: Db, q: SupplierScoreQuery) =>
  many<ScoreRecord>(
    db,
    `SELECT h.supplier_id AS "supplierId", p.name AS "supplierName", count(*)::int AS receipts,
        round(100.0 * count(*) FILTER (WHERE r.received_on <= h.expected_date) / NULLIF(count(h.expected_date), 0), 0)::text AS "onTimePercent",
        trim_scale(round(100 * sum(g.rejected) / sum(g.received), 1))::text AS "rejectedPercent"
       FROM goods_receipts r JOIN purchase_documents h ON h.company_id = r.company_id AND h.id = r.order_id JOIN parties p ON p.company_id = h.company_id AND p.id = h.supplier_id,
         LATERAL (SELECT sum(rejected) AS rejected, sum(received) AS received FROM goods_receipt_lines WHERE company_id = r.company_id AND receipt_id = r.id) g
      WHERE r.company_id = $1 AND r.status = 'posted' AND r.received_on BETWEEN $2 AND $3 GROUP BY h.supplier_id, p.name ORDER BY p.name`,
    [db.companyId, q.from, q.to],
  );

export const findSettings = (db: Db) =>
  one<ProcurementSettings>(
    db,
    `SELECT auto_approve_below::text AS "autoApproveBelow", allow_self_approval AS "allowSelfApproval", trim_scale(quantity_tolerance)::text AS "quantityTolerance", trim_scale(rate_tolerance)::text AS "rateTolerance", hold_bills AS "holdBills"
       FROM procurement_settings WHERE company_id = $1`,
    [db.companyId],
  );
export const saveSettings = async (db: Db, s: ProcurementSettings, userId: string): Promise<string> =>
  (await one<{ id: string }>(
    db,
    `INSERT INTO procurement_settings (company_id, auto_approve_below, allow_self_approval, quantity_tolerance, rate_tolerance, hold_bills, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
     ON CONFLICT (company_id) DO UPDATE SET auto_approve_below = EXCLUDED.auto_approve_below, allow_self_approval = EXCLUDED.allow_self_approval, quantity_tolerance = EXCLUDED.quantity_tolerance,
       rate_tolerance = EXCLUDED.rate_tolerance, hold_bills = EXCLUDED.hold_bills, updated_by = EXCLUDED.updated_by, updated_at = now(), version = procurement_settings.version + 1 RETURNING id`,
    [db.companyId, s.autoApproveBelow, s.allowSelfApproval, s.quantityTolerance, s.rateTolerance, s.holdBills, userId],
  ))!.id;
