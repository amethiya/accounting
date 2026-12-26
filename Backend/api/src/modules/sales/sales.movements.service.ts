import { many } from '../../common/module-kit.js';
import type { ModuleCtx } from '../../common/module-kit.js';

/**
 * T-6706 - the e-way bill module's read-only window onto posted invoices and issued challans that move goods. Amounts are
 * the document's own snapshots; nothing is worked out again. It takes no permission decisions.
 */
type Db = Pick<ModuleCtx, 'client' | 'companyId'>;

export interface GoodsMovement {
  id: string;
  docType: 'sales_invoice' | 'delivery_challan';
  number: string | null;
  date: string;
  customerId: string;
  customerName: string;
  customerGstin: string | null;
  customerStateCode: string;
  billingAddress: string | null;
  shipToName: string | null;
  shipToAddress: string | null;
  shipToStateCode: string | null;
  placeOfSupply: string;
  supplierStateCode: string | null;
  grandTotal: string;
  /** Goods with tax. Exempt goods billed together with taxable ones do not count (rule 138(1), explanation 2). */
  value: string;
  /** Any line of goods without an HSN code. */
  hsnMissing: boolean;
}

export interface MovementLine {
  documentId: string;
  itemName: string;
  hsnCode: string | null;
  unit: string;
  quantity: string | null;
  taxableAmount: string;
  cgstRate: string;
  sgstRate: string;
  igstRate: string;
  cessRate: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
}

export interface MovementFilter {
  ids?: string[];
  range?: { from: string; to: string };
  docType?: GoodsMovement['docType'];
}

export const listGoodsMovements = (db: Db, f: MovementFilter) =>
  many<GoodsMovement>(
    db,
    `SELECT d.id, d.doc_type::text AS "docType", d.number, d.date::text AS date, d.customer_id AS "customerId", d.customer_name AS "customerName",
            d.customer_gstin AS "customerGstin", d.customer_state_code::text AS "customerStateCode", d.billing_address AS "billingAddress",
            d.ship_to_name AS "shipToName", d.ship_to_address AS "shipToAddress", d.ship_to_state_code::text AS "shipToStateCode",
            d.place_of_supply::text AS "placeOfSupply", d.supplier_state_code::text AS "supplierStateCode", d.grand_total::text AS "grandTotal",
            (CASE WHEN g.taxed > 0 THEN g.taxed ELSE g.total END)::text AS value, g.hsn_missing AS "hsnMissing"
       FROM sales_documents d
       JOIN LATERAL (
              SELECT count(*) AS n, COALESCE(sum(l.line_total), 0) AS total,
                     COALESCE(sum(l.line_total) FILTER (WHERE l.tax_rate > 0 OR l.cess_rate > 0), 0) AS taxed,
                     bool_or(COALESCE(l.hsn_code, '') = '') AS hsn_missing
                FROM sales_document_lines l
               WHERE l.company_id = d.company_id AND l.document_id = d.id AND l.item_type = 'goods'
            ) g ON g.n > 0
      WHERE d.company_id = $1 AND NOT d.withdrawn
        AND ((d.doc_type = 'sales_invoice' AND d.status = 'posted') OR (d.doc_type = 'delivery_challan' AND d.status = 'issued'))
        AND ($2::uuid[] IS NULL OR d.id = ANY($2)) AND ($3::date IS NULL OR d.date BETWEEN $3 AND $4) AND ($5::text IS NULL OR d.doc_type::text = $5)
      ORDER BY d.date DESC, d.series_seq DESC NULLS LAST, d.id`,
    [db.companyId, f.ids ?? null, f.range?.from ?? null, f.range?.to ?? null, f.docType ?? null],
  );

export const listMovementLines = (db: Db, documentIds: string[]) =>
  many<MovementLine>(
    db,
    `SELECT l.document_id AS "documentId", l.item_name AS "itemName", l.hsn_code AS "hsnCode", l.unit, l.quantity::text AS quantity, l.taxable_amount::text AS "taxableAmount",
            l.cgst_rate::text AS "cgstRate", l.sgst_rate::text AS "sgstRate", l.igst_rate::text AS "igstRate", l.cess_rate::text AS "cessRate",
            l.cgst_amount::text AS cgst, l.sgst_amount::text AS sgst, l.igst_amount::text AS igst, l.cess_amount::text AS cess
       FROM sales_document_lines l
      WHERE l.company_id = $1 AND l.document_id = ANY($2::uuid[]) AND l.item_type = 'goods'
      ORDER BY l.document_id, l.line_no`,
    [db.companyId, documentIds],
  );
