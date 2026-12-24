import type { Gst2bRowView, ItcDecisionAction, ItcDocumentType, ItcIgnoreReason } from '@books/shared';
import type { PoolClient } from 'pg';

/**
 * T-1906 - SQL for the ITC match: reads of the active 2B upload and its rows (T-1905 tables, same module) and the
 * `gst_itc_decisions` table. Every statement carries an explicit `company_id` (HANDOFF 9.8) on top of forced RLS.
 * No business logic.
 */

export interface ActiveUpload {
  id: string;
  period: string;
  fileName: string;
  uploadedAt: string;
}

export async function findActiveUpload(client: PoolClient, companyId: string, period: string): Promise<ActiveUpload | null> {
  const { rows } = await client.query<{ id: string; period: string; file_name: string; uploaded_at: string }>(
    `SELECT id, period, file_name, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS uploaded_at
       FROM gst_2b_uploads
      WHERE company_id = $1 AND period = $2 AND is_active AND status = 'ready' AND discarded_at IS NULL
      LIMIT 1`,
    [companyId, period],
  );
  const r = rows[0];
  return r ? { id: r.id, period: r.period, fileName: r.file_name, uploadedAt: r.uploaded_at } : null;
}

/** Active uploads of the months `from`..`to` (inclusive, `YYYY-MM`), oldest first. */
export async function listActiveUploads(client: PoolClient, companyId: string, from: string, to: string): Promise<ActiveUpload[]> {
  const { rows } = await client.query<{ id: string; period: string; file_name: string; uploaded_at: string }>(
    `SELECT id, period, file_name, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS uploaded_at
       FROM gst_2b_uploads
      WHERE company_id = $1 AND is_active AND status = 'ready' AND discarded_at IS NULL
        AND period >= $2 AND period <= $3 AND period ~ '^[0-9]{4}-[0-9]{2}$'
      ORDER BY period`,
    [companyId, from, to],
  );
  return rows.map((r) => ({ id: r.id, period: r.period, fileName: r.file_name, uploadedAt: r.uploaded_at }));
}

export interface PortalRowRecord extends Gst2bRowView {
  docNumberKey: string;
}

interface RowDb {
  id: string;
  row_key: string;
  section: Gst2bRowView['section'];
  doc_type: Gst2bRowView['docType'];
  supplier_gstin: string;
  supplier_name: string | null;
  doc_number: string;
  doc_number_key: string;
  doc_date: string;
  original_doc_number: string | null;
  place_of_supply: string | null;
  reverse_charge: boolean;
  itc_available: boolean;
  itc_unavailable_reason: string | null;
  invoice_value: string;
  taxable: string;
  igst: string;
  cgst: string;
  sgst: string;
  cess: string;
  supplier_period: string | null;
  supplier_filing_date: string | null;
}

/** Every row of one upload (an upload holds at most a few thousand). */
export async function listUploadRows(client: PoolClient, companyId: string, uploadId: string): Promise<PortalRowRecord[]> {
  const { rows } = await client.query<RowDb>(
    `SELECT id, row_key, section, doc_type, supplier_gstin, supplier_name, doc_number, doc_number_key,
            to_char(doc_date, 'YYYY-MM-DD') AS doc_date, original_doc_number, place_of_supply, reverse_charge, itc_available,
            itc_unavailable_reason, invoice_value::text, taxable::text, igst::text, cgst::text, sgst::text, cess::text,
            supplier_period, to_char(supplier_filing_date, 'YYYY-MM-DD') AS supplier_filing_date
       FROM gst_2b_rows WHERE company_id = $1 AND upload_id = $2
      ORDER BY doc_date, supplier_gstin, doc_number_key, id`,
    [companyId, uploadId],
  );
  return rows.map((r) => ({
    id: r.id,
    rowKey: r.row_key,
    section: r.section,
    docType: r.doc_type,
    supplierGstin: r.supplier_gstin,
    supplierName: r.supplier_name,
    docNumber: r.doc_number,
    docNumberKey: r.doc_number_key,
    docDate: r.doc_date,
    originalDocNumber: r.original_doc_number,
    placeOfSupply: r.place_of_supply,
    reverseCharge: r.reverse_charge,
    itcAvailable: r.itc_available,
    itcUnavailableReason: r.itc_unavailable_reason,
    invoiceValue: r.invoice_value,
    taxable: r.taxable,
    igst: r.igst,
    cgst: r.cgst,
    sgst: r.sgst,
    cess: r.cess,
    supplierPeriod: r.supplier_period,
    supplierFilingDate: r.supplier_filing_date,
  }));
}

/** The period of the newest active upload that holds this row key, or null. */
export async function findRowPeriod(client: PoolClient, companyId: string, rowKey: string): Promise<string | null> {
  const { rows } = await client.query<{ period: string }>(
    `SELECT u.period FROM gst_2b_rows r JOIN gst_2b_uploads u ON u.id = r.upload_id AND u.company_id = r.company_id
      WHERE r.company_id = $1 AND r.row_key = $2 AND u.is_active AND u.status = 'ready' AND u.discarded_at IS NULL
      ORDER BY u.period DESC LIMIT 1`,
    [companyId, rowKey],
  );
  return rows[0]?.period ?? null;
}

// ------------------------------------------------------------------ decisions

export interface DecisionRecord {
  rowKey: string;
  action: ItcDecisionAction;
  documentType: ItcDocumentType | null;
  documentId: string | null;
  reason: ItcIgnoreReason | null;
  note: string | null;
  decidedBy: string;
  decidedByName: string;
  decidedAt: string;
  /** True while the row key still exists in an active upload. */
  live: boolean;
}

interface DecisionDb {
  row_key: string;
  action: ItcDecisionAction;
  document_type: ItcDocumentType | null;
  document_id: string | null;
  reason: ItcIgnoreReason | null;
  note: string | null;
  decided_by: string;
  decided_by_name: string | null;
  decided_at: string;
  live: boolean;
}

const DECISION_SELECT = `SELECT d.row_key, d.action, d.document_type, d.document_id, d.reason, d.note, d.decided_by,
       u.full_name AS decided_by_name, to_char(d.decided_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS decided_at,
       EXISTS (SELECT 1 FROM gst_2b_rows r JOIN gst_2b_uploads up ON up.id = r.upload_id AND up.company_id = r.company_id
                WHERE r.company_id = d.company_id AND r.row_key = d.row_key AND up.is_active AND up.status = 'ready' AND up.discarded_at IS NULL) AS live
  FROM gst_itc_decisions d LEFT JOIN users u ON u.id = d.decided_by`;

const toDecision = (r: DecisionDb): DecisionRecord => ({
  rowKey: r.row_key,
  action: r.action,
  documentType: r.document_type,
  documentId: r.document_id,
  reason: r.reason,
  note: r.note,
  decidedBy: r.decided_by,
  decidedByName: r.decided_by_name ?? '',
  decidedAt: r.decided_at,
  live: r.live,
});

export async function listDecisions(client: PoolClient, companyId: string): Promise<DecisionRecord[]> {
  const { rows } = await client.query<DecisionDb>(`${DECISION_SELECT} WHERE d.company_id = $1`, [companyId]);
  return rows.map(toDecision);
}

export async function findDecision(client: PoolClient, companyId: string, rowKey: string): Promise<DecisionRecord | null> {
  const { rows } = await client.query<DecisionDb>(`${DECISION_SELECT} WHERE d.company_id = $1 AND d.row_key = $2`, [companyId, rowKey]);
  return rows[0] ? toDecision(rows[0]) : null;
}

export async function findDecisionByDocument(
  client: PoolClient,
  companyId: string,
  documentType: ItcDocumentType,
  documentId: string,
): Promise<DecisionRecord | null> {
  const { rows } = await client.query<DecisionDb>(
    `${DECISION_SELECT} WHERE d.company_id = $1 AND d.document_type = $2 AND d.document_id = $3`,
    [companyId, documentType, documentId],
  );
  return rows[0] ? toDecision(rows[0]) : null;
}

export async function upsertDecision(
  client: PoolClient,
  companyId: string,
  v: {
    rowKey: string;
    action: ItcDecisionAction;
    documentType: ItcDocumentType | null;
    documentId: string | null;
    reason: ItcIgnoreReason | null;
    note: string | null;
    userId: string;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO gst_itc_decisions (company_id, row_key, action, document_type, document_id, reason, note, decided_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (company_id, row_key) DO UPDATE
        SET action = EXCLUDED.action, document_type = EXCLUDED.document_type, document_id = EXCLUDED.document_id,
            reason = EXCLUDED.reason, note = EXCLUDED.note, decided_by = EXCLUDED.decided_by, decided_at = now()`,
    [companyId, v.rowKey, v.action, v.documentType, v.documentId, v.reason, v.note, v.userId],
  );
}

export async function deleteDecision(client: PoolClient, companyId: string, rowKey: string): Promise<boolean> {
  const res = await client.query(`DELETE FROM gst_itc_decisions WHERE company_id = $1 AND row_key = $2`, [companyId, rowKey]);
  return (res.rowCount ?? 0) > 0;
}
