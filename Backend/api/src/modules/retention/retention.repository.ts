import type { PoolClient } from 'pg';

/**
 * T-4205: SQL for the uploaded-file purge and the platform overview. Platform-scope sessions only
 * (the callers open one); nothing here takes a company from a client. No business logic.
 */
export type PurgeKind = 'statement' | 'receipt' | 'attachment';

interface KindSql {
  table: string;
  keyColumn: string;
  sizeColumn: string;
  /** The "removed long enough ago and not yet purged" predicate, with $1 = days. */
  due: string;
}

const KINDS: Record<PurgeKind, KindSql> = {
  statement: {
    table: 'statement_uploads',
    keyColumn: 'file_key',
    sizeColumn: 'file_size_bytes',
    due: "status = 'discarded' AND discarded_at < now() - make_interval(days => $1) AND file_purged_at IS NULL",
  },
  receipt: {
    table: 'expense_receipts',
    keyColumn: 'storage_key',
    sizeColumn: 'size_bytes',
    due: 'deleted_at < now() - make_interval(days => $1) AND file_purged_at IS NULL',
  },
  attachment: {
    table: 'purchase_attachments',
    keyColumn: 'storage_key',
    sizeColumn: 'size_bytes',
    due: 'deleted_at < now() - make_interval(days => $1) AND file_purged_at IS NULL',
  },
};

export interface Candidate {
  id: string;
  companyId: string;
  storageKey: string;
  sizeBytes: number;
}

/** Due rows, locked so a concurrent run skips them (SKIP LOCKED). */
export async function lockCandidates(client: PoolClient, kind: PurgeKind, days: number, limit: number): Promise<Candidate[]> {
  const k = KINDS[kind];
  const { rows } = await client.query<{ id: string; company_id: string; storage_key: string; size_bytes: number }>(
    `SELECT id, company_id, ${k.keyColumn} AS storage_key, ${k.sizeColumn} AS size_bytes
       FROM ${k.table} WHERE ${k.due} ORDER BY id LIMIT $2 FOR UPDATE SKIP LOCKED`,
    [days, limit],
  );
  return rows.map((r) => ({ id: r.id, companyId: r.company_id, storageKey: r.storage_key, sizeBytes: Number(r.size_bytes) }));
}

export async function stampPurged(client: PoolClient, kind: PurgeKind, id: string): Promise<void> {
  await client.query(`UPDATE ${KINDS[kind].table} SET file_purged_at = now() WHERE id = $1 AND file_purged_at IS NULL`, [id]);
}

export async function countDue(client: PoolClient, kind: PurgeKind, days: number): Promise<number> {
  const { rows } = await client.query<{ n: string }>(`SELECT count(*) AS n FROM ${KINDS[kind].table} WHERE ${KINDS[kind].due}`, [days]);
  return Number(rows[0]?.n ?? 0);
}

export async function tryAdvisoryLock(client: PoolClient, key: number): Promise<boolean> {
  const { rows } = await client.query<{ ok: boolean }>('SELECT pg_try_advisory_lock($1) AS ok', [key]);
  return rows[0]?.ok === true;
}

export async function advisoryUnlock(client: PoolClient, key: number): Promise<void> {
  await client.query('SELECT pg_advisory_unlock($1)', [key]);
}

export interface RunRow {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  trigger: 'schedule' | 'startup';
  status: 'running' | 'ok' | 'failed';
  statementFiles: number;
  receiptFiles: number;
  attachmentFiles: number;
  bytesFreed: number;
  errors: number;
}

const RUN_COLUMNS = `id, started_at, finished_at, trigger, status, statement_files, receipt_files, attachment_files, bytes_freed, errors`;

interface RawRun {
  id: string;
  started_at: Date;
  finished_at: Date | null;
  trigger: RunRow['trigger'];
  status: RunRow['status'];
  statement_files: number;
  receipt_files: number;
  attachment_files: number;
  bytes_freed: string | number;
  errors: number;
}

const toRun = (r: RawRun): RunRow => ({
  id: r.id,
  startedAt: r.started_at.toISOString(),
  finishedAt: r.finished_at ? r.finished_at.toISOString() : null,
  trigger: r.trigger,
  status: r.status,
  statementFiles: r.statement_files,
  receiptFiles: r.receipt_files,
  attachmentFiles: r.attachment_files,
  bytesFreed: Number(r.bytes_freed),
  errors: r.errors,
});

export async function insertRun(client: PoolClient, trigger: RunRow['trigger']): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    "INSERT INTO file_retention_runs (trigger, status) VALUES ($1, 'running') RETURNING id",
    [trigger],
  );
  return rows[0]!.id;
}

export interface RunTotals {
  statementFiles: number;
  receiptFiles: number;
  attachmentFiles: number;
  bytesFreed: number;
  errors: number;
}

export async function finishRun(client: PoolClient, id: string, status: 'ok' | 'failed', totals: RunTotals, errorSample: string | null): Promise<void> {
  await client.query(
    `UPDATE file_retention_runs SET finished_at = now(), status = $2, statement_files = $3, receipt_files = $4,
       attachment_files = $5, bytes_freed = $6, errors = $7, error_sample = $8 WHERE id = $1`,
    [id, status, totals.statementFiles, totals.receiptFiles, totals.attachmentFiles, totals.bytesFreed, totals.errors, errorSample],
  );
}

export async function listRuns(client: PoolClient, limit: number): Promise<RunRow[]> {
  const { rows } = await client.query<RawRun>(`SELECT ${RUN_COLUMNS} FROM file_retention_runs ORDER BY started_at DESC LIMIT $1`, [limit]);
  return rows.map(toRun);
}
