import type { ShopPlatform } from '@books/shared';

import { many, one, type ModuleCtx } from '../../common/module-kit.js';

/** SQL for online shops and the documents they issued (K15). Every statement carries `company_id` on top of forced RLS. */
export type Db = Pick<ModuleCtx, 'client' | 'companyId'>;

export interface ShopRecord {
  id: string;
  platform: ShopPlatform;
  name: string;
  gstin: string | null;
  partyId: string;
  ledgerId: string;
  version: number;
}
const SHOP = `SELECT s.id, s.platform, s.name, s.gstin, s.party_id AS "partyId", p.ledger_id AS "ledgerId", s.version
  FROM online_shops s JOIN parties p ON p.company_id = s.company_id AND p.id = s.party_id WHERE s.company_id = $1`;
export const listShops = (db: Db) => many<ShopRecord>(db, `${SHOP} ORDER BY lower(s.name)`, [db.companyId]);
export const findShop = (db: Db, id: string) => one<ShopRecord>(db, `${SHOP} AND s.id = $2`, [db.companyId, id]);

export interface ShopMonth {
  shopId: string;
  month: string;
  sales: string;
  returned: string;
  tax: string;
  documents: number;
  lastDate: string;
}
export const listMonths = (db: Db) =>
  many<ShopMonth>(
    db,
    `SELECT shop_id AS "shopId", to_char(date, 'YYYY-MM') AS month, max(date)::text AS "lastDate", count(*)::int AS documents,
            COALESCE(sum(taxable) FILTER (WHERE doc_type = 'invoice'), 0)::text AS sales, COALESCE(sum(taxable) FILTER (WHERE doc_type = 'credit_note'), 0)::text AS returned,
            sum(CASE doc_type WHEN 'invoice' THEN igst + cgst + sgst + cess ELSE -(igst + cgst + sgst + cess) END)::text AS tax
       FROM online_shop_documents WHERE company_id = $1 AND status = 'posted'
      GROUP BY shop_id, to_char(date, 'YYYY-MM') ORDER BY month DESC`,
    [db.companyId],
  );

/** Every document of a shop that still counts, by what makes it the same document in a second file. */
export const listIdentities = (db: Db, shopId: string) =>
  many<{ identity: string; total: string; status: 'posted' | 'cancelled' }>(
    db,
    `SELECT identity, total::text AS total, status FROM online_shop_documents WHERE company_id = $1 AND shop_id = $2 AND status <> 'undone'`,
    [db.companyId, shopId],
  );

export interface NewShopDocument {
  docType: 'invoice' | 'credit_note';
  status: 'posted' | 'cancelled';
  identity: string;
  number: string | null;
  date: string;
  orderRef: string | null;
  buyerGstin: string | null;
  buyerName: string | null;
  placeOfSupply: string;
  supplierStateCode: string;
  taxRegime: 'intra' | 'inter';
  originalNumber: string | null;
  originalDate: string | null;
  taxable: string;
  igst: string;
  cgst: string;
  sgst: string;
  cess: string;
  total: string;
  lines: Array<{ itemName: string; hsn: string | null; quantity: string; taxRate: string; taxable: string; igst: string; cgst: string; sgst: string; cess: string }>;
}
export async function insertDocument(db: Db, shopId: string, importId: string, d: NewShopDocument): Promise<string> {
  const { rows } = await db.client.query<{ id: string }>(
    `WITH doc AS (
       INSERT INTO online_shop_documents (company_id, shop_id, import_id, doc_type, status, identity, number, date, order_ref, buyer_gstin, buyer_name, place_of_supply,
                                          supplier_state_code, tax_regime, original_number, original_date, taxable, igst, cgst, sgst, cess, total)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) RETURNING id)
     , lines AS (
       INSERT INTO online_shop_document_lines (company_id, document_id, line_no, item_name, hsn_code, quantity, tax_rate, taxable, igst, cgst, sgst, cess)
       SELECT $1, doc.id, l.ordinality, l.v->>'itemName', l.v->>'hsn', (l.v->>'quantity')::numeric, (l.v->>'taxRate')::numeric, (l.v->>'taxable')::numeric,
              (l.v->>'igst')::numeric, (l.v->>'cgst')::numeric, (l.v->>'sgst')::numeric, (l.v->>'cess')::numeric
         FROM doc, jsonb_array_elements($23::jsonb) WITH ORDINALITY AS l(v, ordinality))
     SELECT id FROM doc`,
    [
      db.companyId, shopId, importId, d.docType, d.status, d.identity, d.number, d.date, d.orderRef, d.buyerGstin, d.buyerName, d.placeOfSupply,
      d.supplierStateCode, d.taxRegime, d.originalNumber, d.originalDate, d.taxable, d.igst, d.cgst, d.sgst, d.cess, d.total, JSON.stringify(d.lines),
    ],
  );
  return rows[0]!.id;
}

/** Marks an import's documents undone and says how many there were. */
export async function markUndone(db: Db, importId: string): Promise<number> {
  const { rowCount } = await db.client.query(`UPDATE online_shop_documents SET status = 'undone' WHERE company_id = $1 AND import_id = $2 AND status <> 'undone'`, [db.companyId, importId]);
  return rowCount ?? 0;
}

export async function insertPosting(db: Db, p: { id: string; shopId: string; importId: string; kind: 'sales' | 'returns'; month: string; voucherId: string }): Promise<void> {
  await db.client.query(`INSERT INTO online_shop_postings (id, company_id, shop_id, import_id, kind, month, voucher_id) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [
    p.id, db.companyId, p.shopId, p.importId, p.kind, p.month, p.voucherId,
  ]);
}
export const listPostings = (db: Db, importId: string) =>
  many<{ id: string; voucherId: string }>(db, `SELECT id, voucher_id AS "voucherId" FROM online_shop_postings WHERE company_id = $1 AND import_id = $2 ORDER BY month, kind`, [db.companyId, importId]);

// ------------------------------------------------------------------ GST returns

export interface OutwardRow {
  id: string;
  shopId: string;
  shopName: string;
  shopGstin: string | null;
  docType: 'invoice' | 'credit_note';
  status: 'posted' | 'cancelled';
  number: string | null;
  date: string;
  buyerGstin: string | null;
  buyerName: string | null;
  placeOfSupply: string;
  supplierStateCode: string;
  taxRegime: 'intra' | 'inter';
  total: string;
  originalNumber: string | null;
  originalDate: string | null;
  /** The sale a return is about, when the app holds it. */
  origTotal: string | null;
  origPlace: string | null;
  origRegime: 'intra' | 'inter' | null;
  origGstin: string | null;
}
export const listOutward = (db: Db, from: string, to: string) =>
  many<OutwardRow>(
    db,
    `SELECT d.id, d.shop_id AS "shopId", s.name AS "shopName", s.gstin AS "shopGstin", d.doc_type AS "docType", d.status, d.number, d.date::text AS date,
            d.buyer_gstin AS "buyerGstin", d.buyer_name AS "buyerName", d.place_of_supply AS "placeOfSupply", d.supplier_state_code AS "supplierStateCode",
            d.tax_regime AS "taxRegime", d.total::text AS total, d.original_number AS "originalNumber", d.original_date::text AS "originalDate",
            o.total::text AS "origTotal", o.place_of_supply AS "origPlace", o.tax_regime AS "origRegime", o.buyer_gstin AS "origGstin"
       FROM online_shop_documents d
       JOIN online_shops s ON s.company_id = d.company_id AND s.id = d.shop_id
       LEFT JOIN LATERAL (
         SELECT x.total, x.place_of_supply, x.tax_regime, x.buyer_gstin FROM online_shop_documents x
          WHERE d.original_number IS NOT NULL AND x.company_id = d.company_id AND x.shop_id = d.shop_id AND x.doc_type = 'invoice' AND x.status = 'posted'
            AND x.number = d.original_number AND x.date <= d.date ORDER BY x.date DESC LIMIT 1) o ON true
      WHERE d.company_id = $1 AND d.date BETWEEN $2 AND $3 AND d.status <> 'undone' ORDER BY d.date, d.number, d.id`,
    [db.companyId, from, to],
  );
export interface OutwardLineRow {
  documentId: string;
  lineNo: number;
  itemName: string;
  hsn: string | null;
  quantity: string;
  taxRate: string;
  taxable: string;
  igst: string;
  cgst: string;
  sgst: string;
  cess: string;
}
export const listOutwardLines = (db: Db, from: string, to: string) =>
  many<OutwardLineRow>(
    db,
    `SELECT l.document_id AS "documentId", l.line_no AS "lineNo", l.item_name AS "itemName", l.hsn_code AS hsn, l.quantity::text AS quantity, trim_scale(l.tax_rate)::text AS "taxRate",
            l.taxable::text AS taxable, l.igst::text AS igst, l.cgst::text AS cgst, l.sgst::text AS sgst, l.cess::text AS cess
       FROM online_shop_document_lines l JOIN online_shop_documents d ON d.company_id = l.company_id AND d.id = l.document_id
      WHERE l.company_id = $1 AND d.date BETWEEN $2 AND $3 AND d.status = 'posted' ORDER BY l.document_id, l.line_no`,
    [db.companyId, from, to],
  );
