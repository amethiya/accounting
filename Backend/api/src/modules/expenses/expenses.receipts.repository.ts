import type { PoolClient } from 'pg';

/**
 * T-1505 data access for `expense_receipts` (upload, inbox, worker state, suggestion history). Plain SQL
 * through the caller's client, every statement scoped by `company_id`. No business logic: which rows a
 * caller may see is decided by the service and passed in as a `Visibility` filter.
 */

export type ReceiptStatus = 'queued' | 'processing' | 'extracted' | 'failed';

export interface ReceiptFull {
  id: string;
  expenseId: string | null;
  storageKey: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  status: ReceiptStatus;
  extraction: unknown;
  errorCode: string | null;
  attempts: number;
  processedAt: string | null;
  uploadedBy: string;
  createdAt: string;
  expenseNumber: string | null;
  expenseStatus: 'draft' | 'posted' | 'discarded' | 'voided' | null;
}

/**
 * Row filter for the `'uploader'` inbox rule (Q-EXP-12 B): unlinked receipts only by their uploader. The live rule is
 * company-wide (Q-EXP-12 A), in which case the service passes `null` (no row filter); see `RECEIPT_INBOX_VISIBILITY`.
 */
export interface Visibility {
  userId: string;
}

interface Db {
  id: string;
  expense_id: string | null;
  storage_key: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  sha256: string;
  status: ReceiptStatus;
  extraction: unknown;
  error_code: string | null;
  attempts: number;
  processed_at: string | null;
  uploaded_by: string;
  created_at: string;
  expense_number: string | null;
  expense_status: ReceiptFull['expenseStatus'];
}

const TS = (c: string, a: string): string => `to_char(${c} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS ${a}`;

const COLS = `r.id, r.expense_id, r.storage_key, r.file_name, r.content_type, r.size_bytes, r.sha256, r.status, r.extraction,
  r.error_code, r.attempts, ${TS('r.processed_at', 'processed_at')}, r.uploaded_by, ${TS('r.created_at', 'created_at')},
  e.number AS expense_number, e.status AS expense_status`;

const FROM = `expense_receipts r LEFT JOIN expenses e ON e.company_id = r.company_id AND e.id = r.expense_id`;

const map = (r: Db): ReceiptFull => ({
  id: r.id,
  expenseId: r.expense_id,
  storageKey: r.storage_key,
  fileName: r.file_name,
  contentType: r.content_type,
  sizeBytes: r.size_bytes,
  sha256: r.sha256.trim(),
  status: r.status,
  extraction: r.extraction,
  errorCode: r.error_code,
  attempts: r.attempts,
  processedAt: r.processed_at,
  uploadedBy: r.uploaded_by,
  createdAt: r.created_at,
  expenseNumber: r.expense_number,
  expenseStatus: r.expense_status,
});

/**
 * The `'uploader'` visibility predicate as SQL, `$n` being the user id parameter (Q-EXP-12 B): an unlinked receipt is
 * visible to its uploader only; a receipt linked to an expense follows the expense (every `expenses.view` holder).
 * Unused while the inbox is company-wide.
 */
export function visibilitySql(v: Visibility, params: unknown[]): string {
  params.push(v.userId);
  return `(r.expense_id IS NOT NULL OR r.uploaded_by = $${params.length}::uuid)`;
}

export async function findLive(client: PoolClient, companyId: string, id: string, v: Visibility | null, forUpdate = false): Promise<ReceiptFull | null> {
  const params: unknown[] = [companyId, id];
  const vis = v ? ` AND ${visibilitySql(v, params)}` : '';
  const { rows } = await client.query<Db>(
    `SELECT ${COLS} FROM ${FROM} WHERE r.company_id = $1 AND r.id = $2 AND r.deleted_at IS NULL${vis}${forUpdate ? ' FOR UPDATE OF r' : ''}`,
    params,
  );
  return rows[0] ? map(rows[0]) : null;
}

/** The live receipt with this file hash anywhere in the company (visibility is applied by the caller). */
export async function findLiveBySha(client: PoolClient, companyId: string, sha256: string): Promise<ReceiptFull | null> {
  const { rows } = await client.query<Db>(`SELECT ${COLS} FROM ${FROM} WHERE r.company_id = $1 AND r.sha256 = $2 AND r.deleted_at IS NULL`, [companyId, sha256]);
  return rows[0] ? map(rows[0]) : null;
}

export interface InsertReceipt {
  id: string;
  expenseId: string | null;
  storageKey: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  uploadedBy: string;
}

export async function insert(client: PoolClient, companyId: string, v: InsertReceipt): Promise<void> {
  await client.query(
    `INSERT INTO expense_receipts (id, company_id, expense_id, linked_by, linked_at, storage_key, file_name, content_type, size_bytes, sha256, status, uploaded_by)
     VALUES ($1, $2, $3::uuid, CASE WHEN $3::uuid IS NULL THEN NULL ELSE $9::uuid END, CASE WHEN $3::uuid IS NULL THEN NULL ELSE now() END, $4, $5, $6, $7, $8, 'queued', $9::uuid)`,
    [v.id, companyId, v.expenseId, v.storageKey, v.fileName, v.contentType, v.sizeBytes, v.sha256, v.uploadedBy],
  );
}

export interface ListFilter {
  /** `null` = company-wide (no row filter). */
  visibility: Visibility | null;
  /** Filter to this uploader (a user uuid). */
  uploaderId?: string | undefined;
  status?: ReceiptStatus | undefined;
  linked?: boolean | undefined;
  from?: string | undefined;
  to?: string | undefined;
  order: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

export interface UploaderCount {
  id: string;
  count: number;
}

export async function list(client: PoolClient, companyId: string, f: ListFilter): Promise<{ rows: ReceiptFull[]; total: number; uploaders: UploaderCount[] }> {
  const params: unknown[] = [companyId];
  const where = ['r.company_id = $1', 'r.deleted_at IS NULL'];
  if (f.visibility) where.push(visibilitySql(f.visibility, params));
  if (f.status) {
    params.push(f.status);
    where.push(`r.status = $${params.length}::expense_receipt_status`);
  }
  if (f.linked !== undefined) where.push(f.linked ? 'r.expense_id IS NOT NULL' : 'r.expense_id IS NULL');
  if (f.from) {
    params.push(f.from);
    where.push(`(r.created_at AT TIME ZONE 'Asia/Kolkata')::date >= $${params.length}::date`);
  }
  if (f.to) {
    params.push(f.to);
    where.push(`(r.created_at AT TIME ZONE 'Asia/Kolkata')::date <= $${params.length}::date`);
  }
  // The uploader list reflects every filter except the uploader one, so the filter can still be changed.
  const uploaderRows = await client.query<{ uploaded_by: string; n: string }>(
    `SELECT r.uploaded_by, count(*)::text AS n FROM ${FROM} WHERE ${where.join(' AND ')} GROUP BY r.uploaded_by ORDER BY count(*) DESC, r.uploaded_by LIMIT 50`,
    params,
  );
  if (f.uploaderId) {
    params.push(f.uploaderId);
    where.push(`r.uploaded_by = $${params.length}::uuid`);
  }
  const clause = where.join(' AND ');
  const total = await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM ${FROM} WHERE ${clause}`, params);
  const dir = f.order === 'asc' ? 'ASC' : 'DESC';
  const { rows } = await client.query<Db>(
    `SELECT ${COLS} FROM ${FROM} WHERE ${clause} ORDER BY r.created_at ${dir}, r.id ${dir} LIMIT ${f.pageSize} OFFSET ${(f.page - 1) * f.pageSize}`,
    params,
  );
  return {
    rows: rows.map(map),
    total: Number(total.rows[0]?.n ?? '0'),
    uploaders: uploaderRows.rows.map((u) => ({ id: u.uploaded_by, count: Number(u.n) })),
  };
}

export async function userNames(client: PoolClient, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const { rows } = await client.query<{ id: string; full_name: string }>(`SELECT id, full_name FROM users WHERE id = ANY($1::uuid[])`, [unique]);
  return new Map(rows.map((r) => [r.id, r.full_name]));
}

export async function softDelete(client: PoolClient, companyId: string, id: string, userId: string): Promise<void> {
  await client.query(`UPDATE expense_receipts SET deleted_at = now(), deleted_by = $3 WHERE company_id = $1 AND id = $2 AND deleted_at IS NULL`, [companyId, id, userId]);
}

export async function unlink(client: PoolClient, companyId: string, id: string): Promise<void> {
  await client.query(`UPDATE expense_receipts SET expense_id = NULL, linked_by = NULL, linked_at = NULL WHERE company_id = $1 AND id = $2 AND deleted_at IS NULL`, [companyId, id]);
}

/** D10: a failed receipt goes back to the queue. */
export async function resetForRetry(client: PoolClient, companyId: string, id: string): Promise<void> {
  await client.query(`UPDATE expense_receipts SET status = 'queued', error_code = NULL, processed_at = NULL WHERE company_id = $1 AND id = $2 AND deleted_at IS NULL`, [companyId, id]);
}

// ------------------------------------------------------------------ worker

/** Worker phase 1: `processing` and one more attempt. */
export async function markProcessing(client: PoolClient, companyId: string, id: string): Promise<void> {
  await client.query(`UPDATE expense_receipts SET status = 'processing', attempts = attempts + 1 WHERE company_id = $1 AND id = $2 AND deleted_at IS NULL`, [companyId, id]);
}

export async function markExtracted(client: PoolClient, companyId: string, id: string, extraction: unknown): Promise<void> {
  await client.query(
    `UPDATE expense_receipts SET status = 'extracted', extraction = $3::jsonb, processed_at = now(), error_code = NULL WHERE company_id = $1 AND id = $2 AND deleted_at IS NULL`,
    [companyId, id, JSON.stringify(extraction)],
  );
}

export async function markFailed(client: PoolClient, companyId: string, id: string, errorCode: string): Promise<void> {
  await client.query(`UPDATE expense_receipts SET status = 'failed', error_code = $3, processed_at = now() WHERE company_id = $1 AND id = $2 AND deleted_at IS NULL`, [companyId, id, errorCode]);
}

/** D4 sweep, platform scope: ids only. Queued, or processing for longer than `staleMinutes`. */
export async function listPending(client: PoolClient, staleMinutes: number): Promise<Array<{ id: string; companyId: string; attempts: number }>> {
  const { rows } = await client.query<{ id: string; company_id: string; attempts: number }>(
    `SELECT id, company_id, attempts FROM expense_receipts
      WHERE deleted_at IS NULL
        AND (status = 'queued' OR (status = 'processing' AND created_at < now() - ($1::int * interval '1 minute')))
      ORDER BY created_at LIMIT 1000`,
    [staleMinutes],
  );
  return rows.map((r) => ({ id: r.id, companyId: r.company_id, attempts: r.attempts }));
}

// -------------------------------------------------------- suggestion history

export interface HistoryHit {
  categoryId: string;
}

/**
 * D6: the first line's category of the most recent non-discarded expense, matched by party, or (no party)
 * by the same vendor GSTIN or normalised typed vendor name. Newest first; the caller checks the category is usable.
 */
export async function lastCategoryCandidates(
  client: PoolClient,
  companyId: string,
  by: { partyId: string } | { vendorGstin: string | null; vendorNameKey: string | null },
  limit = 10,
): Promise<string[]> {
  const params: unknown[] = [companyId];
  let match: string;
  if ('partyId' in by) {
    params.push(by.partyId);
    match = `e.party_id = $2::uuid`;
  } else {
    const parts: string[] = [];
    if (by.vendorGstin) {
      params.push(by.vendorGstin);
      parts.push(`upper(e.vendor_gstin) = $${params.length}`);
    }
    if (by.vendorNameKey) {
      params.push(by.vendorNameKey);
      parts.push(`trim(regexp_replace(lower(e.vendor_name), '[^[:alnum:]]+', ' ', 'g')) = $${params.length}`);
    }
    if (parts.length === 0) return [];
    match = `e.party_id IS NULL AND (${parts.join(' OR ')})`;
  }
  const { rows } = await client.query<{ category_id: string }>(
    `SELECT l.category_id FROM expenses e
       JOIN expense_lines l ON l.company_id = e.company_id AND l.expense_id = e.id AND l.line_no = 1
      WHERE e.company_id = $1 AND e.status <> 'discarded' AND ${match}
      ORDER BY e.date DESC, e.created_at DESC LIMIT ${limit}`,
    params,
  );
  return rows.map((r) => r.category_id);
}

/** Transaction-scoped advisory lock on (company, file hash): serialises concurrent uploads of the same bytes. */
export async function lockSha(client: PoolClient, companyId: string, sha256: string): Promise<void> {
  await client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1 || ':' || $2, 0))`, [companyId, sha256]);
}
