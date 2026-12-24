import type { PoolClient } from 'pg';

import type { Plan } from './imports.plan.js';
import * as repo from './imports.repository.js';
import type { SheetFile } from './imports.sheets.js';
import { AppError } from '../../common/errors.js';
import { pool } from '../../db/client.js';
import type { BookImportJobData } from '../../jobs/queues.js';
import { recordOn } from '../audit/audit.service.js';
import * as reviewService from '../review/review.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';
import { setSessionVars } from '../tenancy/tenancy.session.js';

/** What every kind of import shares on the worker's side: its transaction, its audit rows and how a refusal names its row. */

/** The three steps of one kind of import. Each of the last two runs in the one transaction that also closes the import. */
export interface PurposeSteps {
  /** Reads the files outside any transaction, then plans against the books. */
  read(files: SheetFile[], row: repo.ImportRecord): Promise<(client: PoolClient, row: repo.ImportRecord) => Promise<Plan>>;
  apply(client: PoolClient, row: repo.ImportRecord, userId: string, progress: (done: number) => Promise<void>): Promise<{ result: repo.ImportResult; handled: number }>;
  undo(client: PoolClient, row: repo.ImportRecord, userId: string, reason: string, progress: (done: number) => Promise<void>): Promise<{ undone: number; handled: number }>;
}

/** The person's own context in the company, as a request of theirs would have it. */
export async function personCtx(client: PoolClient, companyId: string, userId: string): Promise<reviewService.ReviewCtx> {
  const tenancy = await tenancyService.openJobCompanySession(client, userId, companyId);
  return reviewService.buildReviewCtx({ client, companyId, userId, tenancy });
}

/** Hands every row without a problem to `each`, a page at a time, and keeps what it made. */
export async function eachRow(
  client: PoolClient,
  row: repo.ImportRecord,
  progress: (done: number) => Promise<void>,
  each: (r: repo.RowRecord) => Promise<string | null>,
): Promise<number> {
  let handled = 0;
  for (let after = 0; ; ) {
    const rows = await repo.pageGoodRows(client, row.companyId, row.id, after, 200);
    if (rows.length === 0) return handled;
    const targets: Array<{ id: string; targetId: string }> = [];
    for (const r of rows) {
      const id = await onRow(r.title, () => each(r));
      if (id !== null) targets.push({ id: r.id, targetId: id });
      handled += 1;
      if (handled % 20 === 0) await progress(handled);
    }
    after = rows[rows.length - 1]!.seq;
    await repo.setTargets(client, row.companyId, targets);
  }
}

export async function withCompanyTx<T>(companyId: string, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await setSessionVars(client, { userId: null, scopeType: 'company', companyId, partnerId: null, caFirmId: null });
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function audit(client: PoolClient, companyId: string, userId: string, action: string, importId: string, summary: Record<string, unknown>): Promise<void> {
  await recordOn(client, { action, scopeType: 'company', scopeId: companyId, companyId, entityType: 'book_import', entityId: importId, summary }, { userId });
}

/** A typed reason for the person, with the row it happened on. */
class RowError extends Error {
  constructor(
    readonly error: AppError,
    readonly row: string,
  ) {
    super(error.reason);
  }
}
export function reasonOf(error: unknown): { code: string; params: Record<string, string> } | null {
  const inner = error instanceof RowError ? error.error : error;
  if (!(inner instanceof AppError)) return null;
  const params = Object.fromEntries(Object.entries(inner.params ?? {}).map(([k, v]) => [k, String(v)]));
  return { code: inner.reason, params: error instanceof RowError ? { ...params, row: error.row } : params };
}
export async function onRow<T>(title: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    throw error instanceof AppError ? new RowError(error, title) : error;
  }
}

/** Progress is written on its own connection, so the person sees it while the one big transaction is open. */
export function progressOf(data: BookImportJobData): (done: number) => Promise<void> {
  return (done) => withCompanyTx(data.companyId, (client) => repo.patchImport(client, data.companyId, data.importId, { progressDone: done }));
}
