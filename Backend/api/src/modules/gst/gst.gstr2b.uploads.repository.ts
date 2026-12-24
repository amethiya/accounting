import type { Gst2bRowListQuery, Gst2bSummary } from '@books/shared';
import type { PoolClient } from 'pg';

import { escapeLike } from '../../lib/sql.js';

/**
 * SQL for `gst_2b_uploads` and `gst_2b_rows` (T-1905). Every statement carries an explicit `company_id` (HANDOFF 9.8)
 * on top of forced RLS. No business logic. Rows are insert-only (trigger); uploads are never deleted.
 */

export interface UploadRow {
  id: string;
  period: string | null;
  sourceFormat: 'json' | 'xlsx';
  storageKey: string;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  status: 'queued' | 'processing' | 'ready' | 'failed';
  errorCode: string | null;
  attempts: number;
  isActive: boolean;
  supersededBy: string | null;
  rowCount: number;
  supplierCount: number;
  summary: unknown;
  uploadedBy: string;
  uploadedByName: string;
  uploadedAt: string;
  processedAt: string | null;
  discardedAt: string | null;
}

interface Db {
  id: string;
  period: string | null;
  source_format: UploadRow['sourceFormat'];
  storage_key: string;
  file_name: string;
  size_bytes: number;
  sha256: string;
  status: UploadRow['status'];
  error_code: string | null;
  attempts: number;
  is_active: boolean;
  superseded_by: string | null;
  row_count: number;
  supplier_count: number;
  summary: unknown;
  uploaded_by: string;
  uploaded_by_name: string | null;
  uploaded_at: string;
  processed_at: string | null;
  discarded_at: string | null;
}

const TS = (c: string, a: string): string => `to_char(${c} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS ${a}`;

const COLS = `u.id, u.period, u.source_format, u.storage_key, u.file_name, u.size_bytes, u.sha256, u.status, u.error_code, u.attempts,
  u.is_active, u.superseded_by, u.row_count, u.supplier_count, u.summary, u.uploaded_by, usr.full_name AS uploaded_by_name,
  ${TS('u.created_at', 'uploaded_at')}, ${TS('u.processed_at', 'processed_at')}, ${TS('u.discarded_at', 'discarded_at')}`;

const FROM = `gst_2b_uploads u LEFT JOIN users usr ON usr.id = u.uploaded_by`;

const toRow = (r: Db): UploadRow => ({
  id: r.id,
  period: r.period,
  sourceFormat: r.source_format,
  storageKey: r.storage_key,
  fileName: r.file_name,
  sizeBytes: r.size_bytes,
  sha256: r.sha256,
  status: r.status,
  errorCode: r.error_code,
  attempts: r.attempts,
  isActive: r.is_active,
  supersededBy: r.superseded_by,
  rowCount: r.row_count,
  supplierCount: r.supplier_count,
  summary: r.summary,
  uploadedBy: r.uploaded_by,
  uploadedByName: r.uploaded_by_name ?? '',
  uploadedAt: r.uploaded_at,
  processedAt: r.processed_at,
  discardedAt: r.discarded_at,
});

/** Serialises two uploads of the same bytes for one company, so the duplicate check is exact. */
export async function lockSha(client: PoolClient, companyId: string, sha256: string): Promise<void> {
  await client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1 || ':gst2b:' || $2, 0))`, [companyId, sha256]);
}

/** Serialises changes to the active upload of one month. */
export async function lockPeriod(client: PoolClient, companyId: string, period: string): Promise<void> {
  await client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1 || ':gst2b-period:' || $2, 0))`, [companyId, period]);
}

export async function findActiveBySha(client: PoolClient, companyId: string, sha256: string): Promise<string | null> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT id FROM gst_2b_uploads WHERE company_id = $1 AND sha256 = $2 AND is_active LIMIT 1`,
    [companyId, sha256],
  );
  return rows[0]?.id ?? null;
}

export async function insertUpload(
  client: PoolClient,
  companyId: string,
  v: { id: string; sourceFormat: string; storageKey: string; fileName: string; sizeBytes: number; sha256: string; uploadedBy: string },
): Promise<void> {
  await client.query(
    `INSERT INTO gst_2b_uploads (id, company_id, source_format, storage_key, file_name, size_bytes, sha256, uploaded_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [v.id, companyId, v.sourceFormat, v.storageKey, v.fileName, v.sizeBytes, v.sha256, v.uploadedBy],
  );
}

export async function findUpload(client: PoolClient, companyId: string, id: string, forUpdate = false): Promise<UploadRow | null> {
  const { rows } = await client.query<Db>(`SELECT ${COLS} FROM ${FROM} WHERE u.company_id = $1 AND u.id = $2${forUpdate ? ' FOR UPDATE OF u' : ''}`, [companyId, id]);
  return rows[0] ? toRow(rows[0]) : null;
}

export async function listUploads(
  client: PoolClient,
  companyId: string,
  q: { period?: string | undefined; status?: string | undefined; includeDiscarded: boolean; page: number; pageSize: number },
): Promise<{ rows: UploadRow[]; total: number }> {
  const where = ['u.company_id = $1'];
  const params: unknown[] = [companyId];
  if (q.period) {
    params.push(q.period);
    where.push(`u.period = $${params.length}`);
  }
  if (q.status) {
    params.push(q.status);
    where.push(`u.status = $${params.length}`);
  }
  if (!q.includeDiscarded) where.push('u.discarded_at IS NULL');
  const clause = where.join(' AND ');
  const total = await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM gst_2b_uploads u WHERE ${clause}`, params);
  params.push(q.pageSize, (q.page - 1) * q.pageSize);
  const { rows } = await client.query<Db>(
    `SELECT ${COLS} FROM ${FROM} WHERE ${clause} ORDER BY u.created_at DESC, u.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  return { rows: rows.map(toRow), total: Number(total.rows[0]?.n ?? '0') };
}

// ------------------------------------------------------------------ worker state

export async function markProcessing(client: PoolClient, companyId: string, id: string): Promise<void> {
  await client.query(`UPDATE gst_2b_uploads SET status = 'processing', attempts = attempts + 1 WHERE company_id = $1 AND id = $2`, [companyId, id]);
}

export async function markFailed(client: PoolClient, companyId: string, id: string, errorCode: string, summary: Gst2bSummary | null): Promise<void> {
  await client.query(
    `UPDATE gst_2b_uploads SET status = 'failed', error_code = $3, summary = $4::jsonb, is_active = false, processed_at = now()
      WHERE company_id = $1 AND id = $2`,
    [companyId, id, errorCode, summary ? JSON.stringify(summary) : null],
  );
}

export async function resetForRetry(client: PoolClient, companyId: string, id: string): Promise<void> {
  await client.query(
    `UPDATE gst_2b_uploads SET status = 'queued', error_code = NULL, attempts = 0, summary = NULL, processed_at = NULL WHERE company_id = $1 AND id = $2`,
    [companyId, id],
  );
}

/** Deactivates whichever upload of the month is active (other than `id`), pointing it at `id`. */
export async function supersedeActive(client: PoolClient, companyId: string, period: string, id: string): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(
    `UPDATE gst_2b_uploads SET is_active = false, superseded_by = $3 WHERE company_id = $1 AND period = $2 AND is_active AND id <> $3 RETURNING id`,
    [companyId, period, id],
  );
  return rows.map((r) => r.id);
}

export async function markReady(
  client: PoolClient,
  companyId: string,
  id: string,
  v: { period: string; rowCount: number; supplierCount: number; summary: Gst2bSummary },
): Promise<void> {
  await client.query(
    `UPDATE gst_2b_uploads SET status = 'ready', error_code = NULL, period = $3, row_count = $4, supplier_count = $5, summary = $6::jsonb,
            is_active = true, superseded_by = NULL, processed_at = now()
      WHERE company_id = $1 AND id = $2`,
    [companyId, id, v.period, v.rowCount, v.supplierCount, JSON.stringify(v.summary)],
  );
}

export interface NewRow {
  rowKey: string;
  section: string;
  docType: string;
  supplierGstin: string;
  supplierName: string | null;
  docNumber: string;
  docNumberKey: string;
  docDate: string;
  originalDocNumber: string | null;
  originalDocDate: string | null;
  placeOfSupply: string | null;
  reverseCharge: boolean;
  itcAvailable: boolean;
  itcUnavailableReason: string | null;
  invoiceType: string | null;
  invoiceValue: string;
  taxable: string;
  igst: string;
  cgst: string;
  sgst: string;
  cess: string;
  supplierPeriod: string | null;
  supplierFilingDate: string | null;
}

const ROW_COLUMNS = [
  'row_key', 'section', 'doc_type', 'supplier_gstin', 'supplier_name', 'doc_number', 'doc_number_key', 'doc_date', 'original_doc_number',
  'original_doc_date', 'place_of_supply', 'reverse_charge', 'itc_available', 'itc_unavailable_reason', 'invoice_type', 'invoice_value',
  'taxable', 'igst', 'cgst', 'sgst', 'cess', 'supplier_period', 'supplier_filing_date',
] as const;

/** Inserts rows in batches (one multi-row INSERT per 500). */
export async function insertRows(client: PoolClient, companyId: string, uploadId: string, rows: NewRow[]): Promise<void> {
  const BATCH = 500;
  for (let start = 0; start < rows.length; start += BATCH) {
    const chunk = rows.slice(start, start + BATCH);
    const params: unknown[] = [companyId, uploadId];
    const tuples = chunk.map((r) => {
      const values = [
        r.rowKey, r.section, r.docType, r.supplierGstin, r.supplierName, r.docNumber, r.docNumberKey, r.docDate, r.originalDocNumber,
        r.originalDocDate, r.placeOfSupply, r.reverseCharge, r.itcAvailable, r.itcUnavailableReason, r.invoiceType, r.invoiceValue,
        r.taxable, r.igst, r.cgst, r.sgst, r.cess, r.supplierPeriod, r.supplierFilingDate,
      ];
      const marks = values.map((v) => {
        params.push(v);
        return `$${params.length}`;
      });
      return `($1, $2, ${marks.join(', ')})`;
    });
    await client.query(`INSERT INTO gst_2b_rows (company_id, upload_id, ${ROW_COLUMNS.join(', ')}) VALUES ${tuples.join(', ')}`, params);
  }
}

// ------------------------------------------------------------------ discard

export async function markDiscarded(client: PoolClient, companyId: string, id: string, userId: string): Promise<void> {
  await client.query(
    `UPDATE gst_2b_uploads SET discarded_at = now(), discarded_by = $3, is_active = false WHERE company_id = $1 AND id = $2`,
    [companyId, id, userId],
  );
}

/** The most recent earlier ready, undiscarded upload of the month (the one a discard re-activates). */
export async function findPreviousReady(client: PoolClient, companyId: string, period: string, before: string, excludeId: string): Promise<string | null> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT id FROM gst_2b_uploads
      WHERE company_id = $1 AND period = $2 AND status = 'ready' AND discarded_at IS NULL AND id <> $4
        AND created_at < (SELECT created_at FROM gst_2b_uploads WHERE company_id = $1 AND id = $3)
      ORDER BY created_at DESC, id DESC LIMIT 1 FOR UPDATE`,
    [companyId, period, before, excludeId],
  );
  return rows[0]?.id ?? null;
}

export async function activate(client: PoolClient, companyId: string, id: string): Promise<void> {
  await client.query(`UPDATE gst_2b_uploads SET is_active = true, superseded_by = NULL WHERE company_id = $1 AND id = $2`, [companyId, id]);
}

/** Uploads that were pointed at `supersededId` now have no successor. */
export async function clearSupersededBy(client: PoolClient, companyId: string, supersededId: string): Promise<void> {
  await client.query(`UPDATE gst_2b_uploads SET superseded_by = NULL WHERE company_id = $1 AND superseded_by = $2`, [companyId, supersededId]);
}

// ------------------------------------------------------------------ rows

export interface RowRecord {
  id: string;
  rowKey: string;
  section: 'b2b' | 'b2ba' | 'cdnr' | 'cdnra';
  docType: 'invoice' | 'credit_note' | 'debit_note';
  supplierGstin: string;
  supplierName: string | null;
  docNumber: string;
  docDate: string;
  originalDocNumber: string | null;
  placeOfSupply: string | null;
  reverseCharge: boolean;
  itcAvailable: boolean;
  itcUnavailableReason: string | null;
  invoiceValue: string;
  taxable: string;
  igst: string;
  cgst: string;
  sgst: string;
  cess: string;
  supplierPeriod: string | null;
  supplierFilingDate: string | null;
}

interface RowDb {
  id: string;
  row_key: string;
  section: RowRecord['section'];
  doc_type: RowRecord['docType'];
  supplier_gstin: string;
  supplier_name: string | null;
  doc_number: string;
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

export async function listRows(client: PoolClient, companyId: string, uploadId: string, q: Gst2bRowListQuery): Promise<{ rows: RowRecord[]; total: number }> {
  const where = ['company_id = $1', 'upload_id = $2'];
  const params: unknown[] = [companyId, uploadId];
  if (q.section) {
    params.push(q.section);
    where.push(`section = $${params.length}`);
  }
  if (q.supplierGstin) {
    params.push(q.supplierGstin);
    where.push(`supplier_gstin = $${params.length}`);
  }
  if (q.search) {
    params.push(`%${escapeLike(q.search)}%`);
    const n = params.length;
    where.push(`(supplier_name ILIKE $${n} OR supplier_gstin ILIKE $${n} OR doc_number ILIKE $${n})`);
  }
  const clause = where.join(' AND ');
  const total = await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM gst_2b_rows WHERE ${clause}`, params);
  params.push(q.pageSize, (q.page - 1) * q.pageSize);
  const { rows } = await client.query<RowDb>(
    `SELECT id, row_key, section, doc_type, supplier_gstin, supplier_name, doc_number, to_char(doc_date, 'YYYY-MM-DD') AS doc_date,
            original_doc_number, place_of_supply, reverse_charge, itc_available, itc_unavailable_reason,
            invoice_value::text, taxable::text, igst::text, cgst::text, sgst::text, cess::text, supplier_period,
            to_char(supplier_filing_date, 'YYYY-MM-DD') AS supplier_filing_date
       FROM gst_2b_rows WHERE ${clause}
      ORDER BY doc_date, supplier_gstin, doc_number_key, id LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  return {
    rows: rows.map((r) => ({
      id: r.id,
      rowKey: r.row_key,
      section: r.section,
      docType: r.doc_type,
      supplierGstin: r.supplier_gstin,
      supplierName: r.supplier_name,
      docNumber: r.doc_number,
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
    })),
    total: Number(total.rows[0]?.n ?? '0'),
  };
}

/** D4 sweep, platform scope: ids only. Queued, or processing for longer than `staleMinutes`. */
export async function listPending(client: PoolClient, staleMinutes: number): Promise<Array<{ id: string; companyId: string; attempts: number }>> {
  const { rows } = await client.query<{ id: string; company_id: string; attempts: number }>(
    `SELECT id, company_id, attempts FROM gst_2b_uploads
      WHERE discarded_at IS NULL
        AND (status = 'queued' OR (status = 'processing' AND created_at < now() - ($1::int * interval '1 minute')))
      ORDER BY created_at LIMIT 1000`,
    [staleMinutes],
  );
  return rows.map((r) => ({ id: r.id, companyId: r.company_id, attempts: r.attempts }));
}
