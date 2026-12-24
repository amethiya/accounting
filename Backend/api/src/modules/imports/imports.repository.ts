import type { BookImportAnalysis, BookImportListQuery, BookImportMapping, BookImportRowsQuery, BookImportSource, BookImportStatus, ImportIssue, ImportPurpose, ImportRowKind } from '@books/shared';
import type { PoolClient } from 'pg';

import type { RowPayload } from './imports.books.types.js';
import type { PlanRow } from './imports.plan.js';
import { escapeLike } from '../../lib/sql.js';

/** SQL for `book_imports` and `book_import_rows` (T-2101). Every statement carries `company_id` on top of forced RLS. No business logic. */
export interface ImportFile {
  name: string;
  storageKey: string;
  sizeBytes: number;
  sha256: string;
  extension: 'xml' | 'xlsx' | 'csv';
}
export interface ImportResult {
  groups: number;
  accounts: number;
  items: number;
  entries: number;
  leftOut: number;
  invoices?: number;
  bills?: number;
  drafts?: number;
  shopDocuments?: number;
}
export interface ImportRecord {
  id: string;
  companyId: string;
  purpose: ImportPurpose;
  source: BookImportSource;
  status: BookImportStatus;
  version: number;
  round: number;
  files: ImportFile[];
  mapping: BookImportMapping;
  analysis: BookImportAnalysis | null;
  leaveOutProblems: boolean;
  errorCode: string | null;
  errorParams: Record<string, string> | null;
  progressDone: number;
  progressTotal: number;
  result: ImportResult | null;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  confirmedBy: string | null;
  completedAt: string | null;
  undoneBy: string | null;
  undoneAt: string | null;
  undoReason: string | null;
}
/** What an import changed on a record that already existed. */
export interface BeforeValues {
  /** The value the import set, so an undo can tell whether somebody has changed it since. */
  set: { opening: string; rate?: string };
  opening: string;
  rate?: string;
}
export interface RowRecord {
  id: string;
  seq: number;
  kind: ImportRowKind;
  title: string;
  detail: string;
  date: string | null;
  amount: string | null;
  side: 'dr' | 'cr' | null;
  action: 'create' | 'match' | 'skip';
  issues: ImportIssue[];
  payload: RowPayload;
  sourceKey: string | null;
  targetId: string | null;
  before: BeforeValues | null;
}

const TS = (c: string, a: string): string => `to_char(${c} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "${a}"`;
const COLS = `i.id, i.company_id AS "companyId", i.purpose, i.source, i.status, i.version, i.round, i.files, i.mapping, i.analysis,
  i.leave_out_problems AS "leaveOutProblems", i.error_code AS "errorCode", i.error_params AS "errorParams",
  i.progress_done AS "progressDone", i.progress_total AS "progressTotal", i.result, i.created_by AS "createdBy",
  COALESCE(u.full_name, '') AS "createdByName", i.confirmed_by AS "confirmedBy", i.undone_by AS "undoneBy", i.undo_reason AS "undoReason",
  ${TS('i.created_at', 'createdAt')}, ${TS('i.completed_at', 'completedAt')}, ${TS('i.undone_at', 'undoneAt')}`;
const FROM = 'book_imports i LEFT JOIN users u ON u.id = i.created_by';
const ROW_COLS = `id, seq, kind, title, detail, row_date::text AS date, amount::text AS amount, side, action, issues, payload,
  source_key AS "sourceKey", target_id AS "targetId", before`;

/** One import at a time changes a company's books. */
export async function lockCompanyImports(client: PoolClient, companyId: string): Promise<void> {
  await client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1 || ':book-import', 0))`, [companyId]);
}

export async function insertImport(
  client: PoolClient,
  companyId: string,
  v: { id: string; purpose: ImportPurpose; source: BookImportSource; files: ImportFile[]; mapping: BookImportMapping; createdBy: string },
): Promise<void> {
  await client.query(`INSERT INTO book_imports (id, company_id, purpose, source, files, mapping, created_by) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)`, [
    v.id, companyId, v.purpose, v.source, JSON.stringify(v.files), JSON.stringify(v.mapping), v.createdBy,
  ]);
}

export async function findImport(client: PoolClient, companyId: string, id: string, forUpdate = false): Promise<ImportRecord | null> {
  const { rows } = await client.query<ImportRecord>(`SELECT ${COLS} FROM ${FROM} WHERE i.company_id = $1 AND i.id = $2${forUpdate ? ' FOR UPDATE OF i' : ''}`, [companyId, id]);
  return rows[0] ?? null;
}

export async function listImports(client: PoolClient, companyId: string, q: BookImportListQuery): Promise<{ rows: ImportRecord[]; total: number }> {
  const where = `i.company_id = $1 AND i.purpose = $2 AND i.status <> 'discarded'`;
  const total = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM book_imports i WHERE ${where}`, [companyId, q.purpose]);
  const { rows } = await client.query<ImportRecord>(`SELECT ${COLS} FROM ${FROM} WHERE ${where} ORDER BY i.created_at DESC, i.id LIMIT $3 OFFSET $4`, [
    companyId, q.purpose, q.pageSize, (q.page - 1) * q.pageSize,
  ]);
  return { rows, total: total.rows[0]?.n ?? 0 };
}

export interface ImportPatch {
  status?: BookImportStatus;
  mapping?: BookImportMapping;
  analysis?: BookImportAnalysis;
  leaveOutProblems?: boolean;
  error?: { code: string; params: Record<string, string> } | null;
  progressDone?: number;
  progressTotal?: number;
  result?: ImportResult;
  confirmedBy?: string;
  undoneBy?: string;
  undoReason?: string;
  completed?: boolean;
  undone?: boolean;
  /** A new round of work for the queue, and a new version for whoever is looking at the import. */
  bump?: boolean;
}

export async function patchImport(client: PoolClient, companyId: string, id: string, p: ImportPatch): Promise<void> {
  const sets = ['updated_at = now()'];
  const params: unknown[] = [companyId, id];
  const set = (sql: string, value: unknown): void => {
    params.push(value);
    sets.push(sql.replace('?', `$${params.length}`));
  };
  if (p.status !== undefined) set('status = ?', p.status);
  if (p.mapping !== undefined) set('mapping = ?::jsonb', JSON.stringify(p.mapping));
  if (p.analysis !== undefined) set('analysis = ?::jsonb', JSON.stringify(p.analysis));
  if (p.leaveOutProblems !== undefined) set('leave_out_problems = ?', p.leaveOutProblems);
  if (p.error !== undefined) {
    set('error_code = ?', p.error?.code ?? null);
    set('error_params = ?::jsonb', p.error ? JSON.stringify(p.error.params) : null);
  }
  if (p.progressDone !== undefined) set('progress_done = ?', p.progressDone);
  if (p.progressTotal !== undefined) set('progress_total = ?', p.progressTotal);
  if (p.result !== undefined) set('result = ?::jsonb', JSON.stringify(p.result));
  if (p.confirmedBy !== undefined) set('confirmed_by = ?', p.confirmedBy);
  if (p.undoneBy !== undefined) set('undone_by = ?', p.undoneBy);
  if (p.undoReason !== undefined) set('undo_reason = ?', p.undoReason);
  if (p.completed) sets.push('completed_at = now()');
  if (p.undone) sets.push('undone_at = now()');
  if (p.bump) sets.push('version = version + 1', 'round = round + 1');
  await client.query(`UPDATE book_imports SET ${sets.join(', ')} WHERE company_id = $1 AND id = $2`, params);
}

// ---------------------------------------------------------------- rows

const CHUNK = 1000;

export async function replaceRows(client: PoolClient, companyId: string, importId: string, rows: PlanRow[]): Promise<void> {
  await client.query(`DELETE FROM book_import_rows WHERE company_id = $1 AND import_id = $2`, [companyId, importId]);
  for (let from = 0; from < rows.length; from += CHUNK) {
    const part = rows.slice(from, from + CHUNK).map((r, i) => ({
      seq: from + i + 1,
      kind: r.kind,
      title: r.title,
      detail: r.detail,
      row_date: r.date,
      amount: r.amount,
      side: r.side,
      action: r.action,
      has_error: r.issues.some((x) => x.severity === 'error'),
      has_warning: r.issues.some((x) => x.severity === 'warning'),
      issues: r.issues,
      payload: r.payload,
      source_key: r.sourceKey,
      target_id: r.targetId,
    }));
    await client.query(
      `INSERT INTO book_import_rows (company_id, import_id, seq, kind, title, detail, row_date, amount, side, action, has_error, has_warning, issues, payload, source_key, target_id)
       SELECT $1, $2, x.seq, x.kind, x.title, x.detail, x.row_date, x.amount, x.side, x.action, x.has_error, x.has_warning, x.issues, x.payload, x.source_key, x.target_id
         FROM jsonb_to_recordset($3::jsonb) AS x(seq int, kind text, title text, detail text, row_date date, amount numeric, side text, action text,
              has_error boolean, has_warning boolean, issues jsonb, payload jsonb, source_key text, target_id uuid)`,
      [companyId, importId, JSON.stringify(part)],
    );
  }
}

/** Rows without an error, in order, after `afterSeq`. */
export async function pageGoodRows(client: PoolClient, companyId: string, importId: string, afterSeq: number, limit = CHUNK): Promise<RowRecord[]> {
  const { rows } = await client.query<RowRecord>(
    `SELECT ${ROW_COLS} FROM book_import_rows WHERE company_id = $1 AND import_id = $2 AND seq > $3 AND NOT has_error ORDER BY seq LIMIT $4`,
    [companyId, importId, afterSeq, limit],
  );
  return rows;
}

export async function countRows(client: PoolClient, companyId: string, importId: string): Promise<{ good: number; errors: number }> {
  const { rows } = await client.query<{ good: number; errors: number }>(
    `SELECT count(*) FILTER (WHERE NOT has_error)::int AS good, count(*) FILTER (WHERE has_error)::int AS errors
       FROM book_import_rows WHERE company_id = $1 AND import_id = $2`,
    [companyId, importId],
  );
  return rows[0] ?? { good: 0, errors: 0 };
}

export async function listRows(client: PoolClient, companyId: string, importId: string, q: BookImportRowsQuery): Promise<{ rows: RowRecord[]; total: number }> {
  const where = ['company_id = $1', 'import_id = $2', 'kind = $3'];
  const params: unknown[] = [companyId, importId, q.kind];
  if (q.show === 'errors') where.push('has_error');
  if (q.show === 'warnings') where.push('has_warning', 'NOT has_error');
  if (q.search) {
    params.push(`%${escapeLike(q.search)}%`);
    where.push(`(title ILIKE $${params.length} OR detail ILIKE $${params.length})`);
  }
  const clause = where.join(' AND ');
  const total = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM book_import_rows WHERE ${clause}`, params);
  const { rows } = await client.query<RowRecord>(
    `SELECT ${ROW_COLS} FROM book_import_rows WHERE ${clause} ORDER BY has_error DESC, has_warning DESC, seq LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, q.pageSize, (q.page - 1) * q.pageSize],
  );
  return { rows, total: total.rows[0]?.n ?? 0 };
}

export async function setTargets(client: PoolClient, companyId: string, rows: Array<{ id: string; targetId: string; before?: BeforeValues | null }>): Promise<void> {
  if (rows.length === 0) return;
  await client.query(
    `UPDATE book_import_rows r SET target_id = x.target_id, before = x.before
       FROM jsonb_to_recordset($2::jsonb) AS x(id uuid, target_id uuid, before jsonb) WHERE r.company_id = $1 AND r.id = x.id`,
    [companyId, JSON.stringify(rows.map((r) => ({ id: r.id, target_id: r.targetId, before: r.before ?? null })))],
  );
}

/** Entries earlier imports put in the books and nobody has undone: source key and the voucher (or, for stock alone, the row itself). */
export async function listImportedEntries(client: PoolClient, companyId: string): Promise<Array<{ rowId: string; sourceKey: string; targetId: string }>> {
  const { rows } = await client.query<{ rowId: string; sourceKey: string; targetId: string }>(
    `SELECT r.id AS "rowId", r.source_key AS "sourceKey", r.target_id AS "targetId"
       FROM book_import_rows r JOIN book_imports i ON i.company_id = r.company_id AND i.id = r.import_id
      WHERE r.company_id = $1 AND r.kind = 'entry' AND r.target_id IS NOT NULL AND r.source_key IS NOT NULL
        AND i.status IN ('completed','undo_queued','undoing')`,
    [companyId],
  );
  return rows;
}

/** K3: the invoices and bills earlier imports made and nobody has undone. */
export async function listImportedDocuments(client: PoolClient, companyId: string): Promise<Array<{ sourceKey: string; targetId: string }>> {
  const { rows } = await client.query<{ sourceKey: string; targetId: string }>(
    `SELECT r.source_key AS "sourceKey", r.target_id AS "targetId"
       FROM book_import_rows r JOIN book_imports i ON i.company_id = r.company_id AND i.id = r.import_id
      WHERE r.company_id = $1 AND r.kind = 'invoice' AND r.target_id IS NOT NULL AND r.source_key IS NOT NULL
        AND i.status IN ('completed','undo_queued','undoing')`,
    [companyId],
  );
  return rows;
}

/** Entry titles by row id, for the stock ledger's document column. */
export async function findEntryNumbers(client: PoolClient, companyId: string, ids: string[]): Promise<Map<string, string>> {
  const { rows } = await client.query<{ id: string; title: string }>(`SELECT id, title FROM book_import_rows WHERE company_id = $1 AND id = ANY($2::uuid[])`, [companyId, ids]);
  return new Map(rows.map((r) => [r.id, r.title]));
}

/** Platform-scope read of ids only, for the start-up sweep: work nobody has touched for `staleMinutes`. */
export async function listPending(client: PoolClient, staleMinutes: number): Promise<Array<{ id: string; companyId: string; status: BookImportStatus; round: number }>> {
  const { rows } = await client.query<{ id: string; companyId: string; status: BookImportStatus; round: number }>(
    `SELECT id, company_id AS "companyId", status, round FROM book_imports
      WHERE status IN ('queued','import_queued','undo_queued')
         OR (status IN ('reading','importing','undoing') AND updated_at < now() - make_interval(mins => $1))`,
    [staleMinutes],
  );
  return rows;
}
