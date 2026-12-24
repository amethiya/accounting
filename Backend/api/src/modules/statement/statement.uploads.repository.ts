import type {
  ColumnMapping,
  ColumnMappingDetails,
  StatementBalanceCheck,
  StatementMappingOrigin,
  StatementMappingSourceKind,
  StatementUploadStatus,
  StatementWarning,
} from '@books/shared';
import type { PoolClient } from 'pg';

import type { UploadableFileType } from './statement.types.js';
import { escapeLike } from '../../lib/sql.js';

/**
 * Data access for `statement_uploads` and `statement_column_mappings`
 * (T-0402). Data access only — every rule lives in the services. Every query
 * carries an explicit `company_id = $N`; RLS is the second layer, not the
 * only one (HANDOFF §9.8).
 *
 * `bankAccountName` / `uploadedByName` come from read-only display joins to
 * `bank_accounts` and `users` — a SQL join for a label, not a cross-module
 * repository import and not a masters business rule.
 */

export interface UploadRow {
  id: string;
  companyId: string;
  bankAccountId: string;
  bankAccountName: string;
  fileKey: string;
  originalFilename: string;
  fileSizeBytes: number;
  fileSha256: string;
  fileType: UploadableFileType | 'image';
  status: StatementUploadStatus;
  failureCode: string | null;
  failureMessage: string | null;
  attempts: number;
  retryRound: number;
  parserUsed: string | null;
  bankDetected: string | null;
  accountNumberDetected: string | null;
  pageCount: number | null;
  periodFrom: string | null;
  periodTo: string | null;
  openingBalance: string | null;
  closingBalance: string | null;
  warnings: StatementWarning[];
  balanceCheck: StatementBalanceCheck | null;
  rowCount: number;
  balanceMismatchCount: number;
  lowConfidenceCount: number;
  duplicateCount: number;
  assignedCount: number;
  unassignedCount: number;
  uploadedById: string;
  uploadedByName: string;
  createdAt: string;
  parsedAt: string | null;
  discardedAt: string | null;
  mappingRequest: ColumnMappingDetails | null;
  columnMapping: ColumnMapping | null;
  columnMappingOrigin: StatementMappingOrigin | null;
}

interface UploadDbRow {
  id: string;
  company_id: string;
  bank_account_id: string;
  bank_account_name: string;
  file_key: string;
  original_filename: string;
  file_size_bytes: number;
  file_sha256: string;
  file_type: UploadableFileType | 'image';
  status: StatementUploadStatus;
  failure_code: string | null;
  failure_message: string | null;
  attempts: number;
  retry_round: number;
  parser_used: string | null;
  bank_detected: string | null;
  account_number_detected: string | null;
  page_count: number | null;
  period_from: string | null;
  period_to: string | null;
  opening_balance: string | null;
  closing_balance: string | null;
  warnings: StatementWarning[];
  balance_check: StatementBalanceCheck | null;
  row_count: number;
  balance_mismatch_count: number;
  low_confidence_count: number;
  duplicate_count: number;
  assigned_count: number;
  unassigned_count: number;
  uploaded_by: string;
  uploaded_by_name: string;
  created_at: Date;
  parsed_at: Date | null;
  discarded_at: Date | null;
  mapping_request: ColumnMappingDetails | null;
  column_mapping: ColumnMapping | null;
  column_mapping_origin: StatementMappingOrigin | null;
}

function mapRow(row: UploadDbRow): UploadRow {
  return {
    id: row.id,
    companyId: row.company_id,
    bankAccountId: row.bank_account_id,
    bankAccountName: row.bank_account_name,
    fileKey: row.file_key,
    originalFilename: row.original_filename,
    fileSizeBytes: row.file_size_bytes,
    fileSha256: row.file_sha256,
    fileType: row.file_type,
    status: row.status,
    failureCode: row.failure_code,
    failureMessage: row.failure_message,
    attempts: row.attempts,
    retryRound: row.retry_round,
    parserUsed: row.parser_used,
    bankDetected: row.bank_detected,
    accountNumberDetected: row.account_number_detected,
    pageCount: row.page_count,
    periodFrom: row.period_from,
    periodTo: row.period_to,
    openingBalance: row.opening_balance,
    closingBalance: row.closing_balance,
    warnings: row.warnings,
    balanceCheck: row.balance_check,
    rowCount: row.row_count,
    balanceMismatchCount: row.balance_mismatch_count,
    lowConfidenceCount: row.low_confidence_count,
    duplicateCount: row.duplicate_count,
    assignedCount: row.assigned_count,
    unassignedCount: row.unassigned_count,
    uploadedById: row.uploaded_by,
    uploadedByName: row.uploaded_by_name,
    createdAt: new Date(row.created_at).toISOString(),
    parsedAt: row.parsed_at ? new Date(row.parsed_at).toISOString() : null,
    discardedAt: row.discarded_at ? new Date(row.discarded_at).toISOString() : null,
    mappingRequest: row.mapping_request,
    columnMapping: row.column_mapping,
    columnMappingOrigin: row.column_mapping_origin,
  };
}

// Dates are read as text (`to_char`) so the `date` columns never go through a
// JS Date and its timezone; money stays the NUMERIC string node-pg returns.
// Live assigned/unassigned counts exclude duplicates (T-0402 response schema).
const COLUMNS = `u.id, u.company_id, u.bank_account_id, ba.name AS bank_account_name, u.file_key, u.original_filename,
  u.file_size_bytes, u.file_sha256, u.file_type, u.status, u.failure_code, u.failure_message, u.attempts, u.retry_round,
  u.parser_used, u.bank_detected, u.account_number_detected, u.page_count,
  to_char(u.period_from, 'YYYY-MM-DD') AS period_from, to_char(u.period_to, 'YYYY-MM-DD') AS period_to,
  u.opening_balance, u.closing_balance, u.warnings, u.balance_check, u.row_count, u.balance_mismatch_count,
  u.low_confidence_count, u.duplicate_count,
  (SELECT COUNT(*)::int FROM statement_txns t WHERE t.upload_id = u.id AND t.duplicate_of_txn_id IS NULL AND t.assigned_party_id IS NOT NULL) AS assigned_count,
  (SELECT COUNT(*)::int FROM statement_txns t WHERE t.upload_id = u.id AND t.duplicate_of_txn_id IS NULL AND t.assigned_party_id IS NULL) AS unassigned_count,
  u.uploaded_by, usr.full_name AS uploaded_by_name, u.created_at, u.parsed_at, u.discarded_at,
  u.mapping_request, u.column_mapping, u.column_mapping_origin`;

const FROM = `statement_uploads u
  JOIN bank_accounts ba ON ba.id = u.bank_account_id
  JOIN users usr ON usr.id = u.uploaded_by`;

export async function findUploadById(client: PoolClient, companyId: string, id: string): Promise<UploadRow | null> {
  const { rows } = await client.query<UploadDbRow>(`SELECT ${COLUMNS} FROM ${FROM} WHERE u.id = $1 AND u.company_id = $2`, [
    id,
    companyId,
  ]);
  return rows[0] ? mapRow(rows[0]) : null;
}

/** Locks the upload row for the rest of the transaction. Returns the status and retry round only. */
export async function lockUpload(
  client: PoolClient,
  companyId: string,
  id: string,
): Promise<{ id: string; status: StatementUploadStatus; retryRound: number; bankAccountId: string; fileType: UploadableFileType | 'image'; uploadedBy: string } | null> {
  const { rows } = await client.query<{
    id: string;
    status: StatementUploadStatus;
    retry_round: number;
    bank_account_id: string;
    file_type: UploadableFileType | 'image';
    uploaded_by: string;
  }>(
    `SELECT id, status, retry_round, bank_account_id, file_type, uploaded_by
       FROM statement_uploads WHERE id = $1 AND company_id = $2 FOR UPDATE`,
    [id, companyId],
  );
  const row = rows[0];
  return row
    ? { id: row.id, status: row.status, retryRound: row.retry_round, bankAccountId: row.bank_account_id, fileType: row.file_type, uploadedBy: row.uploaded_by }
    : null;
}

export interface ListUploadsFilter {
  companyId: string;
  status: StatementUploadStatus | 'active';
  bankAccountId?: string;
  search?: string;
  page: number;
  pageSize: number;
  sortColumn: 'created_at' | 'period_from';
  sortDir: 'asc' | 'desc';
}

export async function listUploads(client: PoolClient, filter: ListUploadsFilter): Promise<{ rows: UploadRow[]; total: number }> {
  const conditions = ['u.company_id = $1'];
  const params: unknown[] = [filter.companyId];
  const add = (sql: string, value: unknown): void => {
    params.push(value);
    conditions.push(sql.replace('?', `$${params.length}`));
  };
  if (filter.status === 'active') conditions.push(`u.status <> 'discarded'`);
  else add('u.status = ?', filter.status);
  if (filter.bankAccountId) add('u.bank_account_id = ?', filter.bankAccountId);
  if (filter.search) add('u.original_filename ILIKE ?', `%${escapeLike(filter.search)}%`);
  const where = `WHERE ${conditions.join(' AND ')}`;

  const totalResult = await client.query<{ count: number }>(`SELECT COUNT(*)::int AS count FROM statement_uploads u ${where}`, params);
  // `sortColumn`/`sortDir` are whitelisted by the service before they get here.
  const nulls = filter.sortColumn === 'period_from' ? ' NULLS LAST' : '';
  const rowsResult = await client.query<UploadDbRow>(
    `SELECT ${COLUMNS} FROM ${FROM} ${where}
     ORDER BY u.${filter.sortColumn} ${filter.sortDir}${nulls}, u.id ASC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, filter.pageSize, (filter.page - 1) * filter.pageSize],
  );
  return { rows: rowsResult.rows.map(mapRow), total: totalResult.rows[0]?.count ?? 0 };
}

export interface InsertUploadInput {
  id: string;
  companyId: string;
  bankAccountId: string;
  fileKey: string;
  originalFilename: string;
  fileSizeBytes: number;
  fileSha256: string;
  fileType: UploadableFileType;
  uploadedBy: string;
}

export async function insertUpload(client: PoolClient, input: InsertUploadInput): Promise<void> {
  await client.query(
    `INSERT INTO statement_uploads (id, company_id, bank_account_id, file_key, original_filename, file_size_bytes, file_sha256, file_type, uploaded_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      input.id,
      input.companyId,
      input.bankAccountId,
      input.fileKey,
      input.originalFilename,
      input.fileSizeBytes,
      input.fileSha256,
      input.fileType,
      input.uploadedBy,
    ],
  );
}

/** The non-discarded upload of this exact file for this bank account, if any (M2-D10a). */
export async function findLiveUploadBySha(
  client: PoolClient,
  companyId: string,
  bankAccountId: string,
  sha256: string,
): Promise<{ id: string; createdAt: string } | null> {
  const { rows } = await client.query<{ id: string; created_at: Date }>(
    `SELECT id, created_at FROM statement_uploads
      WHERE company_id = $1 AND bank_account_id = $2 AND file_sha256 = $3 AND status <> 'discarded'`,
    [companyId, bankAccountId, sha256],
  );
  const row = rows[0];
  return row ? { id: row.id, createdAt: new Date(row.created_at).toISOString() } : null;
}

/** Back to `queued` for a retry or a submitted mapping: bumps the round, clears the failure. Returns the new round. */
export async function requeueUpload(client: PoolClient, companyId: string, id: string): Promise<number> {
  const { rows } = await client.query<{ retry_round: number }>(
    `UPDATE statement_uploads
        SET status = 'queued', retry_round = retry_round + 1, failure_code = NULL, failure_message = NULL, updated_at = now()
      WHERE id = $1 AND company_id = $2
      RETURNING retry_round`,
    [id, companyId],
  );
  const row = rows[0];
  if (!row) throw new Error('requeueUpload: no row updated.');
  return row.retry_round;
}

export async function setUserColumnMapping(client: PoolClient, companyId: string, id: string, mapping: ColumnMapping): Promise<void> {
  await client.query(
    `UPDATE statement_uploads SET column_mapping = $3::jsonb, column_mapping_origin = 'user', updated_at = now()
      WHERE id = $1 AND company_id = $2`,
    [id, companyId, JSON.stringify(mapping)],
  );
}

export async function markDiscarded(client: PoolClient, companyId: string, id: string, userId: string): Promise<void> {
  await client.query(
    `UPDATE statement_uploads SET status = 'discarded', discarded_at = now(), discarded_by = $3, updated_at = now()
      WHERE id = $1 AND company_id = $2`,
    [id, companyId, userId],
  );
}

// ------------------------------------------------------------ worker updates

export async function markProcessing(client: PoolClient, companyId: string, id: string): Promise<void> {
  await client.query(
    `UPDATE statement_uploads SET status = 'processing', attempts = attempts + 1, updated_at = now()
      WHERE id = $1 AND company_id = $2`,
    [id, companyId],
  );
}

export async function markFailed(
  client: PoolClient,
  companyId: string,
  id: string,
  failureCode: string,
  failureMessage: string,
): Promise<number | null> {
  // Guarded: a redelivered job must never flip a `parsed` (or discarded) upload to `failed`.
  const { rows } = await client.query<{ attempts: number }>(
    `UPDATE statement_uploads SET status = 'failed', failure_code = $3, failure_message = $4, updated_at = now()
      WHERE id = $1 AND company_id = $2 AND status = 'processing'
      RETURNING attempts`,
    [id, companyId, failureCode, failureMessage],
  );
  return rows[0]?.attempts ?? null;
}

export async function markNeedsMapping(
  client: PoolClient,
  companyId: string,
  id: string,
  failureCode: string,
  failureMessage: string,
  mappingRequest: ColumnMappingDetails | null,
): Promise<boolean> {
  // Guarded like `markFailed`; returns whether a row was actually updated.
  const result = await client.query(
    `UPDATE statement_uploads
        SET status = 'needs_mapping', failure_code = $3, failure_message = $4, mapping_request = $5::jsonb, updated_at = now()
      WHERE id = $1 AND company_id = $2 AND status = 'processing'`,
    [id, companyId, failureCode, failureMessage, mappingRequest === null ? null : JSON.stringify(mappingRequest)],
  );
  return (result.rowCount ?? 0) > 0;
}

export interface ParsedUploadUpdate {
  parserUsed: string;
  bankDetected: string | null;
  accountNumberDetected: string | null;
  pageCount: number;
  periodFrom: string | null;
  periodTo: string | null;
  openingBalance: string | null;
  closingBalance: string | null;
  warnings: StatementWarning[];
  balanceCheck: StatementBalanceCheck;
  rowCount: number;
  balanceMismatchCount: number;
  lowConfidenceCount: number;
  duplicateCount: number;
  columnMapping: ColumnMapping | null;
  columnMappingOrigin: StatementMappingOrigin | null;
}

/** `page_count` is only ever set by a successful read, and survives a re-read. */
export async function wasReadBefore(client: PoolClient, companyId: string, id: string): Promise<boolean> {
  const { rowCount } = await client.query('SELECT 1 FROM statement_uploads WHERE id = $1 AND company_id = $2 AND page_count IS NOT NULL', [id, companyId]);
  return (rowCount ?? 0) > 0;
}

export async function markParsed(client: PoolClient, companyId: string, id: string, update: ParsedUploadUpdate): Promise<void> {
  await client.query(
    `UPDATE statement_uploads SET
        status = 'parsed', failure_code = NULL, failure_message = NULL, parsed_at = now(), updated_at = now(),
        parser_used = $3, bank_detected = $4, account_number_detected = $5, page_count = $6,
        period_from = $7, period_to = $8, opening_balance = $9, closing_balance = $10,
        warnings = $11::jsonb, balance_check = $12, row_count = $13, balance_mismatch_count = $14,
        low_confidence_count = $15, duplicate_count = $16,
        column_mapping = $17::jsonb, column_mapping_origin = $18
      WHERE id = $1 AND company_id = $2`,
    [
      id,
      companyId,
      update.parserUsed,
      update.bankDetected,
      update.accountNumberDetected,
      update.pageCount,
      update.periodFrom,
      update.periodTo,
      update.openingBalance,
      update.closingBalance,
      JSON.stringify(update.warnings),
      update.balanceCheck,
      update.rowCount,
      update.balanceMismatchCount,
      update.lowConfidenceCount,
      update.duplicateCount,
      update.columnMapping === null ? null : JSON.stringify(update.columnMapping),
      update.columnMappingOrigin,
    ],
  );
}

// ------------------------------------------------------- remembered mappings

export interface StoredMappingRow {
  id: string;
  /** Raw JSON as stored — the service validates it with the shared Zod schema on read. */
  mapping: unknown;
}

export async function findColumnMapping(
  client: PoolClient,
  companyId: string,
  bankAccountId: string,
  sourceKind: StatementMappingSourceKind,
): Promise<StoredMappingRow | null> {
  const { rows } = await client.query<{ id: string; mapping: unknown }>(
    `SELECT id, mapping FROM statement_column_mappings WHERE company_id = $1 AND bank_account_id = $2 AND source_kind = $3`,
    [companyId, bankAccountId, sourceKind],
  );
  return rows[0] ?? null;
}

export async function upsertColumnMapping(
  client: PoolClient,
  input: { companyId: string; bankAccountId: string; sourceKind: StatementMappingSourceKind; mapping: ColumnMapping; userId: string },
): Promise<void> {
  await client.query(
    `INSERT INTO statement_column_mappings (company_id, bank_account_id, source_kind, mapping, created_by, updated_by)
     VALUES ($1, $2, $3, $4::jsonb, $5, $5)
     ON CONFLICT (company_id, bank_account_id, source_kind)
     DO UPDATE SET mapping = EXCLUDED.mapping, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [input.companyId, input.bankAccountId, input.sourceKind, JSON.stringify(input.mapping), input.userId],
  );
}

export async function touchColumnMappingUsed(client: PoolClient, companyId: string, mappingId: string): Promise<void> {
  await client.query(`UPDATE statement_column_mappings SET last_used_at = now() WHERE id = $1 AND company_id = $2`, [
    mappingId,
    companyId,
  ]);
}

/** Live upload counts by lifecycle state, optionally narrowed to one bank account (summary). */
export async function uploadStateCounts(
  client: PoolClient,
  companyId: string,
  bankAccountId: string | undefined,
): Promise<{ inFlight: number; failed: number; needingMapping: number }> {
  const { rows } = await client.query<{ in_flight: number; failed: number; needing_mapping: number }>(
    `SELECT COUNT(*) FILTER (WHERE status IN ('queued', 'processing'))::int AS in_flight,
            COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
            COUNT(*) FILTER (WHERE status = 'needs_mapping')::int AS needing_mapping
       FROM statement_uploads WHERE company_id = $1 AND ($2::uuid IS NULL OR bank_account_id = $2)`,
    [companyId, bankAccountId ?? null],
  );
  const row = rows[0];
  return { inFlight: row?.in_flight ?? 0, failed: row?.failed ?? 0, needingMapping: row?.needing_mapping ?? 0 };
}
