import type { FxCurrency, FxDocumentListQuery, FxExports, FxGains, FxKind, FxRateListQuery, FxRateView, FxTreatment, LutView } from '@books/shared';

import { likeTerm, many, one, pageQuery, type ModuleCtx } from '../../common/module-kit.js';

/** Every statement of the foreign currency feature. Money and rates come back as text; every query names the company. */
type Db = Pick<ModuleCtx, 'client' | 'companyId'>;
const DAY = (col: string): string => `to_char(${col}, 'YYYY-MM-DD')`;
/** A rate without its trailing zeros. */
const RATE = (col: string): string => `trim_scale(${col})::text`;

// ------------------------------------------------------------------ rates and letters of undertaking

const RATE_USED = `EXISTS (SELECT 1 FROM fx_revaluation_lines l JOIN fx_revaluations v ON v.company_id = l.company_id AND v.id = l.revaluation_id JOIN fx_documents d ON d.company_id = l.company_id AND d.id = l.fx_document_id
    WHERE l.company_id = r.company_id AND v.undone_at IS NULL AND d.currency = r.currency AND l.rate = r.rate
      AND r.on_date = (SELECT max(x.on_date) FROM fx_rates x WHERE x.company_id = r.company_id AND x.currency = r.currency AND x.on_date <= v.as_of))`;
const RATES = `SELECT r.id, r.currency, ${DAY('r.on_date')} AS "onDate", ${RATE('r.rate')} AS rate, ${RATE_USED} AS used, count(*) OVER () AS total_rows FROM fx_rates r WHERE r.company_id = $1`;
export const listRates = (db: Db, q: FxRateListQuery) =>
  pageQuery<FxRateView, FxRateView>(db, q, `${RATES} AND ($2 = 'all' OR r.currency = $2) ORDER BY r.on_date DESC, r.currency`, [db.companyId, q.currency], ({ id, currency, onDate, rate, used }) => ({ id, currency, onDate, rate, used }));
export const findRate = (db: Db, id: string) => one<FxRateView>(db, `${RATES} AND r.id = $2`, [db.companyId, id]);
export const findRateOf = (db: Db, currency: string, onDate: string) => one<FxRateView>(db, `${RATES} AND r.currency = $2 AND r.on_date = $3`, [db.companyId, currency, onDate]);
export const deleteRow = (db: Db, table: 'fx_rates' | 'fx_luts', id: string) => db.client.query(`DELETE FROM ${table} WHERE company_id = $1 AND id = $2`, [db.companyId, id]);
/** The latest rate of each currency on or before a day. */
export const ratesOn = async (db: Db, asOf: string): Promise<Map<string, { rate: string; onDate: string }>> =>
  new Map(
    (
      await many<{ currency: string; rate: string; onDate: string }>(
        db,
        `SELECT DISTINCT ON (currency) currency, ${RATE('rate')} AS rate, ${DAY('on_date')} AS "onDate" FROM fx_rates WHERE company_id = $1 AND on_date <= $2 ORDER BY currency, on_date DESC`,
        [db.companyId, asOf],
      )
    ).map((r) => [r.currency, r]),
  );

const LUTS = `SELECT l.id, l.number, ${DAY('l.valid_from')} AS "validFrom", ${DAY('l.valid_to')} AS "validTo", EXISTS (SELECT 1 FROM fx_documents d WHERE d.company_id = l.company_id AND d.lut_id = l.id) AS used FROM fx_luts l WHERE l.company_id = $1`;
export const listLuts = (db: Db) => many<LutView>(db, `${LUTS} ORDER BY l.valid_from DESC`, [db.companyId]);
export const findLut = (db: Db, id: string) => one<LutView>(db, `${LUTS} AND l.id = $2`, [db.companyId, id]);
export const findLutFor = (db: Db, date: string) => one<LutView>(db, `${LUTS} AND $2::date BETWEEN l.valid_from AND l.valid_to ORDER BY l.valid_from DESC LIMIT 1`, [db.companyId, date]);

// ------------------------------------------------------------------ invoices and bills

export interface DocumentRecord {
  id: string;
  version: number;
  kind: FxKind;
  documentId: string;
  number: string;
  date: string;
  dueDate: string | null;
  partyId: string;
  partyName: string;
  currency: FxCurrency;
  rate: string;
  foreignTotal: string;
  foreignTax: string;
  inrTotal: string;
  posted: boolean;
  treatment: FxTreatment;
  lutNumber: string | null;
  supplierBillNumber: string | null;
  country: string | null;
  portCode: string | null;
  shippingBillNumber: string | null;
  shippingBillDate: string | null;
}
const DOCUMENT = `SELECT f.id, f.version, f.kind, COALESCE(s.id, p.id) AS "documentId", COALESCE(s.number, p.number) AS number, ${DAY('COALESCE(s.date, p.date)')} AS date,
    ${DAY('COALESCE(s.due_date, p.due_date)')} AS "dueDate", COALESCE(s.customer_id, p.supplier_id) AS "partyId", COALESCE(s.customer_name, p.supplier_name) AS "partyName",
    f.currency, ${RATE('f.rate')} AS rate, f.foreign_total::text AS "foreignTotal", f.foreign_tax::text AS "foreignTax", COALESCE(s.grand_total, p.grand_total)::text AS "inrTotal",
    COALESCE(s.status::text, p.status::text) = 'posted' AS posted, f.treatment, l.number AS "lutNumber", p.supplier_bill_number AS "supplierBillNumber", f.country, f.port_code AS "portCode",
    f.shipping_bill_number AS "shippingBillNumber", ${DAY('f.shipping_bill_date')} AS "shippingBillDate", count(*) OVER () AS total_rows
  FROM fx_documents f
  LEFT JOIN sales_documents s ON s.company_id = f.company_id AND s.id = f.sales_document_id
  LEFT JOIN purchase_documents p ON p.company_id = f.company_id AND p.id = f.purchase_document_id
  LEFT JOIN fx_luts l ON l.company_id = f.company_id AND l.id = f.lut_id
  WHERE f.company_id = $1`;
export const findDocument = (db: Db, id: string) => one<DocumentRecord>(db, `${DOCUMENT} AND f.id = $2`, [db.companyId, id]);
export const listDocuments = (db: Db, q: FxDocumentListQuery) =>
  pageQuery<DocumentRecord, DocumentRecord>(
    db,
    q,
    `${DOCUMENT} AND ($2 = 'all' OR f.kind = $2) AND ($3::text IS NULL OR COALESCE(s.number, p.number) ILIKE $3 OR COALESCE(s.customer_name, p.supplier_name) ILIKE $3)
     ORDER BY COALESCE(s.date, p.date) DESC, f.created_at DESC, f.id`,
    [db.companyId, q.kind, likeTerm(q.search)],
    (r) => r,
  );
export const listPosted = (db: Db, asOf: string) =>
  many<DocumentRecord>(db, `${DOCUMENT} AND COALESCE(s.status::text, p.status::text) = 'posted' AND COALESCE(s.date, p.date) <= $2 ORDER BY COALESCE(s.date, p.date), f.created_at, f.id`, [db.companyId, asOf]);
export interface LineRecord {
  id: string;
  item: string;
  hsnCode: string | null;
  description: string | null;
  quantity: string;
  unit: string;
  rate: string;
  discountPercent: string | null;
  amount: string;
}
export const listLines = (db: Db, id: string) =>
  many<LineRecord>(
    db,
    `SELECT l.id, i.name AS item, i.hsn_code AS "hsnCode", l.description, trim_scale(l.quantity)::text AS quantity, i.unit, trim_scale(l.rate)::text AS rate, trim_scale(l.discount_percent)::text AS "discountPercent", l.amount::text AS amount
       FROM fx_document_lines l JOIN items i ON i.company_id = l.company_id AND i.id = l.item_id WHERE l.company_id = $1 AND l.fx_document_id = $2 ORDER BY l.line_no`,
    [db.companyId, id],
  );

// ------------------------------------------------------------------ payments

export interface SettlementRecord {
  id: string;
  date: string;
  foreignAmount: string;
  rate: string;
  inrAmount: string;
  bankCharges: string;
  gain: string;
  account: string;
  reference: string | null;
  voucherId: string;
  undone: boolean;
}
export const listSettlements = (db: Db, documentId: string) =>
  many<SettlementRecord>(
    db,
    `SELECT s.id, ${DAY('s.paid_on')} AS date, s.foreign_amount::text AS "foreignAmount", ${RATE('s.rate')} AS rate, s.inr_amount::text AS "inrAmount", s.bank_charges::text AS "bankCharges", s.gain::text AS gain,
            g.name AS account, s.reference, s.voucher_id AS "voucherId", s.undone_at IS NOT NULL AS undone
       FROM fx_settlements s JOIN ledgers g ON g.company_id = s.company_id AND g.id = s.ledger_id WHERE s.company_id = $1 AND s.fx_document_id = $2 ORDER BY s.paid_on, s.created_at`,
    [db.companyId, documentId],
  );

// ------------------------------------------------------------------ period-end values and reports

export interface RevaluationRecord {
  id: string;
  asOf: string;
  gain: string;
  documents: number;
  by: string;
  voucherId: string;
  reversalVoucherId: string;
  undone: boolean;
}
export const listRevaluations = (db: Db) =>
  many<RevaluationRecord>(
    db,
    `SELECT v.id, ${DAY('v.as_of')} AS "asOf", v.gain::text AS gain, (SELECT count(*)::int FROM fx_revaluation_lines l WHERE l.company_id = v.company_id AND l.revaluation_id = v.id) AS documents, u.full_name AS by,
            v.voucher_id AS "voucherId", v.reversal_voucher_id AS "reversalVoucherId", v.undone_at IS NOT NULL AS undone
       FROM fx_revaluations v JOIN users u ON u.id = v.created_by WHERE v.company_id = $1 ORDER BY v.as_of DESC, v.created_at DESC`,
    [db.companyId],
  );

export async function gains(db: Db, from: string, to: string): Promise<Omit<FxGains, 'net'>> {
  const live = `FROM fx_settlements s JOIN fx_documents f ON f.company_id = s.company_id AND f.id = s.fx_document_id WHERE s.company_id = $1 AND s.undone_at IS NULL AND s.paid_on BETWEEN $2 AND $3`;
  const p = [db.companyId, from, to];
  return {
    byCurrency: await many(
      db,
      `SELECT f.currency, COALESCE(sum(s.foreign_amount) FILTER (WHERE f.kind = 'invoice'), 0)::numeric(18,2)::text AS received, COALESCE(sum(s.foreign_amount) FILTER (WHERE f.kind = 'bill'), 0)::numeric(18,2)::text AS paid,
              COALESCE(sum(s.gain) FILTER (WHERE s.gain > 0), 0)::numeric(18,2)::text AS gain, COALESCE(-sum(s.gain) FILTER (WHERE s.gain < 0), 0)::numeric(18,2)::text AS loss, sum(s.gain)::numeric(18,2)::text AS net
         ${live} GROUP BY f.currency ORDER BY f.currency`,
      p,
    ),
    rows: await many(
      db,
      `SELECT s.id, f.id AS "documentId", f.kind, COALESCE(sd.number, pd.number) AS number, ${DAY('s.paid_on')} AS date, COALESCE(sd.customer_name, pd.supplier_name) AS party, f.currency, s.foreign_amount::text AS "foreignAmount",
              ${RATE('f.rate')} AS "bookedRate", ${RATE('s.rate')} AS rate, s.gain::text AS gain
         FROM fx_settlements s JOIN fx_documents f ON f.company_id = s.company_id AND f.id = s.fx_document_id
         LEFT JOIN sales_documents sd ON sd.company_id = f.company_id AND sd.id = f.sales_document_id
         LEFT JOIN purchase_documents pd ON pd.company_id = f.company_id AND pd.id = f.purchase_document_id
        WHERE s.company_id = $1 AND s.undone_at IS NULL AND s.paid_on BETWEEN $2 AND $3 ORDER BY s.paid_on DESC, s.created_at DESC LIMIT 1000`,
      p,
    ),
  };
}

export const exportsBetween = (db: Db, from: string, to: string) =>
  many<FxExports['rows'][number]>(
    db,
    `SELECT f.id, s.number, ${DAY('s.date')} AS date, s.customer_name AS party, f.country, f.treatment, l.number AS "lutNumber", f.port_code AS "portCode", f.shipping_bill_number AS "shippingBillNumber",
            ${DAY('f.shipping_bill_date')} AS "shippingBillDate", f.currency, f.foreign_total::text AS "foreignTotal", s.taxable_total::text AS taxable, s.igst_total::text AS igst
       FROM fx_documents f JOIN sales_documents s ON s.company_id = f.company_id AND s.id = f.sales_document_id AND s.status = 'posted'
       LEFT JOIN fx_luts l ON l.company_id = f.company_id AND l.id = f.lut_id
      WHERE f.company_id = $1 AND s.date BETWEEN $2 AND $3 ORDER BY s.date, s.number LIMIT 5000`,
    [db.companyId, from, to],
  );
