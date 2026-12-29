import type { ModuleCtx } from '../../common/module-kit.js';
import { many } from '../../common/module-kit.js';

/**
 * T-7102 - the e-invoice module's read-only window onto posted invoices and credit notes to registered or foreign buyers.
 * Amounts are the document's own snapshots; nothing is worked out again. It takes no permission decisions.
 */
type Db = Pick<ModuleCtx, 'client' | 'companyId'>;

export interface ReportableDocument {
  id: string;
  docType: 'sales_invoice' | 'credit_note';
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
  taxRegime: 'intra' | 'inter';
  pricesIncludeTax: boolean;
  roundOff: string;
  tcsAmount: string;
  grandTotal: string;
  originalNumber: string | null;
  originalDate: string | null;
  /** Any tax or cess at all. */
  taxed: boolean;
  /** Every line's HSN or SAC code, blank ones included. */
  hsnCodes: string[];
}

export interface ReportableLine {
  documentId: string;
  itemName: string;
  isService: boolean;
  hsnCode: string | null;
  unit: string;
  quantity: string | null;
  freeQuantity: string;
  rate: string | null;
  grossAmount: string;
  discountAmount: string;
  taxableAmount: string;
  taxRate: string;
  cessRate: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
  lineTotal: string;
}

export interface ReportableFilter {
  ids?: string[];
  range?: { from: string; to: string };
  docType?: ReportableDocument['docType'];
}

export const listReportable = (db: Db, f: ReportableFilter) =>
  many<ReportableDocument>(
    db,
    `SELECT d.id, d.doc_type::text AS "docType", d.number, d.date::text AS date, d.customer_id AS "customerId", d.customer_name AS "customerName",
            NULLIF(d.customer_gstin, '') AS "customerGstin", d.customer_state_code::text AS "customerStateCode", d.billing_address AS "billingAddress",
            d.ship_to_name AS "shipToName", d.ship_to_address AS "shipToAddress", d.ship_to_state_code::text AS "shipToStateCode",
            d.place_of_supply::text AS "placeOfSupply", d.tax_regime::text AS "taxRegime", d.prices_include_tax AS "pricesIncludeTax",
            d.round_off::text AS "roundOff", d.tcs_amount::text AS "tcsAmount", d.grand_total::text AS "grandTotal",
            o.number AS "originalNumber", o.date::text AS "originalDate", g.taxed, g.codes AS "hsnCodes"
       FROM sales_documents d
       LEFT JOIN sales_documents o ON o.company_id = d.company_id AND o.id = d.original_invoice_id
       JOIN LATERAL (
              SELECT COALESCE(bool_or(l.tax_rate > 0 OR l.cess_rate > 0), false) AS taxed, COALESCE(array_agg(COALESCE(l.hsn_code, '')), '{}') AS codes
                FROM sales_document_lines l
               WHERE l.company_id = d.company_id AND l.document_id = d.id
            ) g ON true
      WHERE d.company_id = $1 AND d.doc_type IN ('sales_invoice', 'credit_note') AND d.status = 'posted' AND NOT d.withdrawn
        AND (COALESCE(d.customer_gstin, '') <> '' OR d.place_of_supply = '96')
        AND ($2::uuid[] IS NULL OR d.id = ANY($2)) AND ($3::date IS NULL OR d.date BETWEEN $3 AND $4) AND ($5::text IS NULL OR d.doc_type::text = $5)
      ORDER BY d.date DESC, d.series_seq DESC NULLS LAST, d.id`,
    [db.companyId, f.ids ?? null, f.range?.from ?? null, f.range?.to ?? null, f.docType ?? null],
  );

export const listReportableLines = (db: Db, documentIds: string[]) =>
  many<ReportableLine>(
    db,
    `SELECT l.document_id AS "documentId", l.item_name AS "itemName", l.item_type = 'service' AS "isService", l.hsn_code AS "hsnCode", l.unit,
            l.quantity::text AS quantity, l.free_quantity::text AS "freeQuantity", l.rate::text AS rate, l.gross_amount::text AS "grossAmount",
            l.discount_amount::text AS "discountAmount", l.taxable_amount::text AS "taxableAmount", l.tax_rate::text AS "taxRate", l.cess_rate::text AS "cessRate",
            l.cgst_amount::text AS cgst, l.sgst_amount::text AS sgst, l.igst_amount::text AS igst, l.cess_amount::text AS cess, l.line_total::text AS "lineTotal"
       FROM sales_document_lines l
      WHERE l.company_id = $1 AND l.document_id = ANY($2::uuid[])
      ORDER BY l.document_id, l.line_no`,
    [db.companyId, documentIds],
  );

/** Posted invoices and credit notes that carry these numbers, for reading the government's answer file. */
export const findPostedByNumber = (db: Db, numbers: string[]) =>
  many<{ id: string; number: string; docType: ReportableDocument['docType'] }>(
    db,
    `SELECT id, number, doc_type::text AS "docType" FROM sales_documents
      WHERE company_id = $1 AND doc_type IN ('sales_invoice', 'credit_note') AND status = 'posted' AND NOT withdrawn AND upper(number) = ANY($2::text[])`,
    [db.companyId, numbers.map((n) => n.toUpperCase())],
  );

// ---------------------------------------------------------------- what is printed on the document

export interface EinvoiceStamp {
  irn: string;
  ackNumber: string;
  /** `YYYY-MM-DD`. */
  ackDate: string;
  /** A `data:` picture of the signed code, or null when the user gave none. */
  qr: string | null;
  /** For practice only: the page says so. */
  practice: boolean;
}
type StampReader = (db: Db, documentId: string) => Promise<EinvoiceStamp | null>;
let readStamp: StampReader = async () => null;
/** The e-invoice module says what to print; sales imports nothing from it. */
export function registerEinvoiceStamp(reader: StampReader): void {
  readStamp = reader;
}
export const einvoiceStampOf: StampReader = (db, documentId) => readStamp(db, documentId);
