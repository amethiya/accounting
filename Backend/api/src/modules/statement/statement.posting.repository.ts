import type { StatementTxnFilter } from '@books/shared';
import type { PoolClient } from 'pg';

import { buildTxnWhere, VISIBLE_TXNS } from './statement.txns.repository.js';

/**
 * Data access for statement posting (T-0803). Reads and writes only this
 * module's own tables; the books are reached through `accountingService`.
 * No business rule lives here.
 */

export interface PostingCandidate {
  id: string;
  uploadId: string;
  uploadCreatedAt: string;
  bankAccountId: string;
  seq: number;
  txnDate: string;
  narration: string;
  reference: string | null;
  debit: string | null;
  credit: string | null;
  confidence: string;
  balanceMismatch: boolean;
  assignedPartyId: string | null;
  assignedBy: string | null;
  /** The assigned statement party's state; null when the row is unassigned. */
  partyStatus: 'active' | 'merged' | null;
  mastersPartyId: string | null;
  /** T-0804: the ledger the assigned statement party settles to (instead of a Masters party). */
  settleLedgerId: string | null;
  isDuplicate: boolean;
  voucherId: string | null;
  side: 'purchase' | 'sales';
}

interface CandidateDbRow {
  id: string;
  upload_id: string;
  upload_created_at: Date;
  bank_account_id: string;
  seq: number;
  txn_date: string;
  narration: string;
  reference: string | null;
  debit: string | null;
  credit: string | null;
  confidence: string;
  balance_mismatch: boolean;
  assigned_party_id: string | null;
  assigned_by: string | null;
  party_status: 'active' | 'merged' | null;
  masters_party_id: string | null;
  settle_ledger_id: string | null;
  duplicate_of_txn_id: string | null;
  voucher_id: string | null;
  side: 'purchase' | 'sales';
}

function mapCandidate(row: CandidateDbRow): PostingCandidate {
  return {
    id: row.id,
    uploadId: row.upload_id,
    uploadCreatedAt: new Date(row.upload_created_at).toISOString(),
    bankAccountId: row.bank_account_id,
    seq: row.seq,
    txnDate: row.txn_date,
    narration: row.narration,
    reference: row.reference,
    debit: row.debit,
    credit: row.credit,
    confidence: row.confidence,
    balanceMismatch: row.balance_mismatch,
    assignedPartyId: row.assigned_party_id,
    assignedBy: row.assigned_by,
    partyStatus: row.party_status,
    mastersPartyId: row.masters_party_id,
    settleLedgerId: row.settle_ledger_id,
    isDuplicate: row.duplicate_of_txn_id !== null,
    voucherId: row.voucher_id,
    side: row.side,
  };
}

const SELECT = `SELECT t.id, t.upload_id, u.created_at AS upload_created_at, t.bank_account_id, t.seq,
       to_char(t.txn_date, 'YYYY-MM-DD') AS txn_date, t.narration, t.reference, t.debit, t.credit,
       t.confidence::text AS confidence, t.balance_mismatch, t.assigned_party_id, t.assigned_by,
       sp.status AS party_status, sp.party_id AS masters_party_id, sp.ledger_id AS settle_ledger_id, t.duplicate_of_txn_id, t.voucher_id, t.side
  FROM ${VISIBLE_TXNS}
  LEFT JOIN statement_parties sp ON sp.id = t.assigned_party_id AND sp.company_id = t.company_id`;

/** Row locks in id order (no deadlocks between two bulk actions) plus a SHARE lock on the upload, as T-0403. */
const LOCK = 'ORDER BY t.id FOR UPDATE OF t FOR SHARE OF u';

export type CandidateSelection = { mode: 'ids'; ids: string[] } | { mode: 'filter'; filter: StatementTxnFilter; limit: number };

/**
 * Reads the selected rows with everything eligibility needs. `lock` takes the
 * row locks; the preview reads without them. A missing or foreign id is
 * simply absent from the result.
 */
export async function selectCandidates(
  client: PoolClient,
  companyId: string,
  selection: CandidateSelection,
  lock: boolean,
): Promise<PostingCandidate[]> {
  const order = lock ? LOCK : 'ORDER BY t.id';
  if (selection.mode === 'ids') {
    const { rows } = await client.query<CandidateDbRow>(`${SELECT} WHERE t.company_id = $1 AND t.id = ANY($2::uuid[]) ${order}`, [
      companyId,
      selection.ids,
    ]);
    return rows.map(mapCandidate);
  }
  const where = buildTxnWhere(companyId, selection.filter);
  const { rows } = await client.query<CandidateDbRow>(`${SELECT} ${where.sql} ${order} LIMIT $${where.params.length + 1}`, [
    ...where.params,
    selection.limit,
  ]);
  return rows.map(mapCandidate);
}

/**
 * A SHARE lock on the statement parties a post depends on, in id order, so a
 * concurrent re-link, unlink or merge (which locks the party FOR UPDATE and then
 * counts posted rows) waits for this request and sees its rows.
 */
export async function lockPartiesShared(client: PoolClient, companyId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await client.query(`SELECT id FROM statement_parties WHERE company_id = $1 AND id = ANY($2::uuid[]) ORDER BY id FOR SHARE`, [companyId, ids]);
}

/** Party ids of a plain (unlocked) read, to lock before the rows (same order as assign: party, then rows). */
export async function peekPartyIds(client: PoolClient, companyId: string, selection: CandidateSelection): Promise<string[]> {
  const rows = await selectCandidates(client, companyId, selection, false);
  return [...new Set(rows.map((r) => r.assignedPartyId).filter((id): id is string => id !== null))].sort();
}

export interface PostBatchRow {
  id: string;
  requestHash: string;
  result: unknown;
}

export async function findBatchByKey(client: PoolClient, companyId: string, key: string): Promise<PostBatchRow | null> {
  const { rows } = await client.query<{ id: string; request_hash: string; result: unknown }>(
    `SELECT id, request_hash, result FROM statement_post_batches WHERE company_id = $1 AND idempotency_key = $2`,
    [companyId, key],
  );
  const row = rows[0];
  return row ? { id: row.id, requestHash: row.request_hash, result: row.result } : null;
}

export async function insertBatch(
  client: PoolClient,
  input: {
    id: string;
    companyId: string;
    key: string;
    requestHash: string;
    count: number;
    totalDebit: string;
    totalCredit: string;
    result: unknown;
    userId: string;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO statement_post_batches (id, company_id, idempotency_key, request_hash, txn_count, total_debit, total_credit, result, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
    [input.id, input.companyId, input.key, input.requestHash, input.count, input.totalDebit, input.totalCredit, JSON.stringify(input.result), input.userId],
  );
}

/** Sets the posting columns on the locked rows. Returns how many rows changed (must equal `links.length`). */
export async function markPosted(
  client: PoolClient,
  companyId: string,
  links: Array<{ txnId: string; voucherId: string }>,
  batchId: string,
  userId: string,
): Promise<number> {
  const result = await client.query(
    `UPDATE statement_txns t
        SET voucher_id = v.voucher_id, posted_at = now(), posted_by = $4, post_batch_id = $5, updated_at = now()
       FROM unnest($2::uuid[], $3::uuid[]) AS v(txn_id, voucher_id)
      WHERE t.company_id = $1 AND t.id = v.txn_id AND t.voucher_id IS NULL`,
    [companyId, links.map((l) => l.txnId), links.map((l) => l.voucherId), userId, batchId],
  );
  return result.rowCount ?? 0;
}

export async function markUnposted(client: PoolClient, companyId: string, ids: string[]): Promise<number> {
  const result = await client.query(
    `UPDATE statement_txns
        SET voucher_id = NULL, posted_at = NULL, posted_by = NULL, post_batch_id = NULL, updated_at = now()
      WHERE company_id = $1 AND id = ANY($2::uuid[]) AND voucher_id IS NOT NULL`,
    [companyId, ids],
  );
  return result.rowCount ?? 0;
}
