import type { StatementTxnFilter } from '@books/shared';
import type { PoolClient } from 'pg';

import { STATEMENT_LOW_CONFIDENCE } from '../../config/constants.js';
import { escapeLike } from '../../lib/sql.js';

/**
 * Data access for `statement_txns` (T-0402). The extracted columns
 * (`txn_date`, `narration`, `reference`, `debit`, `credit`, `running_balance`,
 * `confidence`, `page`, `seq`) are INSERT-only: no function here updates them,
 * and none may ever be added (T-0402 *Data changes*). There is no DELETE.
 */

export interface NewTxn {
  uploadId: string;
  bankAccountId: string;
  seq: number;
  page: number;
  sourceRow: number | null;
  txnDate: string;
  narration: string;
  reference: string | null;
  debit: string | null;
  credit: string | null;
  runningBalance: string | null;
  /** Fixed-4-decimal string, e.g. "0.9500". */
  confidence: string;
  balanceMismatch: boolean;
  channel: string;
  detectedPartyRaw: string | null;
  detectedPartyVpa: string | null;
  detectedPartyId: string | null;
  detectionScore: string | null;
  side: 'purchase' | 'sales';
  duplicateOfTxnId: string | null;
  fingerprint: string | null;
  /** T-5501: the bank rule that fills this line in, on behalf of whoever uploaded the statement. */
  filledBy: { ruleId: string; statementPartyId: string; userId: string } | null;
}

const INSERT_CHUNK = 500;

const COLUMNS = [
  'company_id',
  'upload_id',
  'bank_account_id',
  'seq',
  'page',
  'source_row',
  'txn_date',
  'narration',
  'reference',
  'debit',
  'credit',
  'running_balance',
  'confidence',
  'balance_mismatch',
  'channel',
  'detected_party_raw',
  'detected_party_vpa',
  'detected_party_id',
  'detection_score',
  'side',
  'duplicate_of_txn_id',
  'fingerprint',
  'assigned_party_id',
  'assigned_rule_id',
  'assigned_by',
  'assigned_at',
] as const;

/** Bulk insert in chunks of 500 rows (T-0402 step 3). `side_source` takes its default, `auto`. */
export async function insertTxns(client: PoolClient, companyId: string, txns: NewTxn[]): Promise<void> {
  for (let start = 0; start < txns.length; start += INSERT_CHUNK) {
    const chunk = txns.slice(start, start + INSERT_CHUNK);
    const params: unknown[] = [];
    const tuples = chunk.map((txn) => {
      const values: unknown[] = [
        companyId,
        txn.uploadId,
        txn.bankAccountId,
        txn.seq,
        txn.page,
        txn.sourceRow,
        txn.txnDate,
        txn.narration,
        txn.reference,
        txn.debit,
        txn.credit,
        txn.runningBalance,
        txn.confidence,
        txn.balanceMismatch,
        txn.channel,
        txn.detectedPartyRaw,
        txn.detectedPartyVpa,
        txn.detectedPartyId,
        txn.detectionScore,
        txn.side,
        txn.duplicateOfTxnId,
        txn.fingerprint,
        txn.filledBy?.statementPartyId ?? null,
        txn.filledBy?.ruleId ?? null,
        txn.filledBy?.userId ?? null,
        txn.filledBy ? new Date() : null,
      ];
      const placeholders = values.map((value) => {
        params.push(value);
        return `$${params.length}`;
      });
      return `(${placeholders.join(', ')})`;
    });
    await client.query(`INSERT INTO statement_txns (${COLUMNS.join(', ')}) VALUES ${tuples.join(', ')}`, params);
  }
}

/**
 * For each fingerprint, the EARLIEST existing row (by created_at, then seq) in
 * the same company and bank account, in a parsed upload other than `uploadId`
 * (M2-D10b).
 */
export async function findDuplicateCandidates(
  client: PoolClient,
  companyId: string,
  bankAccountId: string,
  uploadId: string,
  fingerprints: string[],
): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  if (fingerprints.length === 0) return found;
  const { rows } = await client.query<{ fingerprint: string; id: string }>(
    `SELECT DISTINCT ON (t.fingerprint) t.fingerprint, t.id
       FROM statement_txns t
       JOIN statement_uploads u ON u.id = t.upload_id
      WHERE t.company_id = $1 AND t.bank_account_id = $2 AND u.company_id = $1
        AND u.status = 'parsed' AND t.upload_id <> $3 AND t.fingerprint = ANY($4::text[])
      ORDER BY t.fingerprint, t.created_at ASC, t.seq ASC`,
    [companyId, bankAccountId, uploadId, fingerprints],
  );
  for (const row of rows) found.set(row.fingerprint, row.id);
  return found;
}

/** How many of an upload's txns a person has assigned to a party (blocks discard). Lines a bank rule filled in are nobody's work yet. */
export async function countAssignedForUpload(client: PoolClient, companyId: string, uploadId: string): Promise<number> {
  const { rows } = await client.query<{ count: number }>(
    `SELECT COUNT(*)::int AS count FROM statement_txns WHERE company_id = $1 AND upload_id = $2 AND assigned_party_id IS NOT NULL AND assigned_rule_id IS NULL`,
    [companyId, uploadId],
  );
  return rows[0]?.count ?? 0;
}

/** Discard: takes back what bank rules filled in (T-5501). */
export async function clearRuleFillsForUpload(client: PoolClient, companyId: string, uploadId: string): Promise<void> {
  await client.query(
    `UPDATE statement_txns SET assigned_party_id = NULL, assigned_rule_id = NULL, assigned_by = NULL, assigned_at = NULL, updated_at = now()
      WHERE company_id = $1 AND upload_id = $2 AND assigned_rule_id IS NOT NULL AND voucher_id IS NULL`,
    [companyId, uploadId],
  );
}

/**
 * Discard: rows in OTHER uploads that were flagged as duplicates of this
 * upload's rows stop being duplicates (otherwise they would stay hidden with
 * nothing visible behind them). Only the flag is cleared — never an extracted
 * column. Returns how many rows were cleared.
 */
export async function clearDuplicatesPointingInto(client: PoolClient, companyId: string, uploadId: string): Promise<number> {
  const result = await client.query(
    `UPDATE statement_txns SET duplicate_of_txn_id = NULL, updated_at = now()
      WHERE company_id = $1 AND upload_id <> $2
        AND duplicate_of_txn_id IN (SELECT id FROM statement_txns WHERE company_id = $1 AND upload_id = $2)`,
    [companyId, uploadId],
  );
  return result.rowCount ?? 0;
}

// ------------------------------------------------------------------- T-0403

/**
 * THE visible-txn predicate, defined once: every txn read and write joins
 * `statement_uploads` and requires `status = 'parsed'`, so rows of discarded,
 * failed or in-flight uploads are invisible and unassignable.
 */
export const VISIBLE_TXNS = `statement_txns t
  JOIN statement_uploads u ON u.id = t.upload_id AND u.status = 'parsed' AND u.company_id = t.company_id`;

interface Where {
  sql: string;
  params: unknown[];
}

/**
 * The ONE WHERE-clause builder behind the list, its summary and every
 * filter-mode selection, so they cannot drift apart. Duplicates are excluded
 * unless `flags === 'duplicate'` (M2-D10).
 */
export function buildTxnWhere(companyId: string, filter: StatementTxnFilter): Where {
  const params: unknown[] = [companyId];
  const conditions = ['t.company_id = $1'];
  const add = (sql: string, value: unknown): void => {
    params.push(value);
    conditions.push(sql.replace('?', `$${params.length}`));
  };

  if (filter.uploadId) add('t.upload_id = ?', filter.uploadId);
  if (filter.bankAccountId) add('t.bank_account_id = ?', filter.bankAccountId);
  if (filter.detectedPartyId === 'none') conditions.push('t.detected_party_id IS NULL');
  else if (filter.detectedPartyId) add('t.detected_party_id = ?', filter.detectedPartyId);
  if (filter.assignedPartyId) add('t.assigned_party_id = ?', filter.assignedPartyId);
  if (filter.assignment === 'unassigned') conditions.push('t.assigned_party_id IS NULL');
  else if (filter.assignment === 'assigned') conditions.push('t.assigned_party_id IS NOT NULL');
  if (filter.direction === 'debit') conditions.push('t.debit IS NOT NULL');
  else if (filter.direction === 'credit') conditions.push('t.credit IS NOT NULL');
  if (filter.side) add('t.side = ?::statement_side', filter.side);
  if (filter.dateFrom) add('t.txn_date >= ?::date', filter.dateFrom);
  if (filter.dateTo) add('t.txn_date <= ?::date', filter.dateTo);
  if (filter.flags === 'low_confidence') add('t.confidence < ?::numeric', STATEMENT_LOW_CONFIDENCE);
  if (filter.flags === 'balance_mismatch') conditions.push('t.balance_mismatch');
  if (filter.filledBy === 'rule') conditions.push('t.assigned_rule_id IS NOT NULL');
  if (filter.posting === 'posted') conditions.push('t.voucher_id IS NOT NULL');
  else if (filter.posting === 'unposted') conditions.push('t.voucher_id IS NULL');
  if (filter.flags === 'duplicate') conditions.push('t.duplicate_of_txn_id IS NOT NULL');
  else conditions.push('t.duplicate_of_txn_id IS NULL');
  if (filter.search) {
    params.push(`%${escapeLike(filter.search)}%`);
    const n = params.length;
    conditions.push(`(t.narration ILIKE $${n} OR t.reference ILIKE $${n} OR t.detected_party_raw ILIKE $${n})`);
  }
  return { sql: `WHERE ${conditions.join(' AND ')}`, params };
}

export interface TxnRow {
  id: string;
  uploadId: string;
  bankAccountId: string;
  bankAccountName: string;
  seq: number;
  page: number;
  txnDate: string;
  narration: string;
  reference: string | null;
  debit: string | null;
  credit: string | null;
  runningBalance: string | null;
  confidence: string;
  balanceMismatch: boolean;
  channel: string;
  detectedPartyRaw: string | null;
  detectedPartyId: string | null;
  detectedPartyName: string | null;
  assignedPartyId: string | null;
  assignedPartyName: string | null;
  assignedById: string | null;
  assignedByName: string | null;
  assignedAt: string | null;
  assignedRuleId: string | null;
  assignedRuleText: string | null;
  side: 'purchase' | 'sales';
  sideSource: 'auto' | 'user';
  duplicateOfTxnId: string | null;
  duplicateOfUploadId: string | null;
  voucherId: string | null;
  postedAt: string | null;
  createdAt: string;
}

interface TxnDbRow {
  id: string;
  upload_id: string;
  bank_account_id: string;
  bank_account_name: string;
  seq: number;
  page: number;
  txn_date: string;
  narration: string;
  reference: string | null;
  debit: string | null;
  credit: string | null;
  running_balance: string | null;
  confidence: string;
  balance_mismatch: boolean;
  channel: string;
  detected_party_raw: string | null;
  detected_party_id: string | null;
  detected_party_name: string | null;
  assigned_party_id: string | null;
  assigned_party_name: string | null;
  assigned_by: string | null;
  assigned_by_name: string | null;
  assigned_at: Date | null;
  assigned_rule_id: string | null;
  assigned_rule_text: string | null;
  side: 'purchase' | 'sales';
  side_source: 'auto' | 'user';
  duplicate_of_txn_id: string | null;
  duplicate_of_upload_id: string | null;
  voucher_id: string | null;
  posted_at: Date | null;
  created_at: Date;
}

function mapTxn(row: TxnDbRow): TxnRow {
  return {
    id: row.id,
    uploadId: row.upload_id,
    bankAccountId: row.bank_account_id,
    bankAccountName: row.bank_account_name,
    seq: row.seq,
    page: row.page,
    txnDate: row.txn_date,
    narration: row.narration,
    reference: row.reference,
    debit: row.debit,
    credit: row.credit,
    runningBalance: row.running_balance,
    confidence: row.confidence,
    balanceMismatch: row.balance_mismatch,
    channel: row.channel,
    detectedPartyRaw: row.detected_party_raw,
    detectedPartyId: row.detected_party_id,
    detectedPartyName: row.detected_party_name,
    assignedPartyId: row.assigned_party_id,
    assignedPartyName: row.assigned_party_name,
    assignedById: row.assigned_by,
    assignedByName: row.assigned_by_name,
    assignedAt: row.assigned_at ? new Date(row.assigned_at).toISOString() : null,
    assignedRuleId: row.assigned_rule_id,
    assignedRuleText: row.assigned_rule_text,
    side: row.side,
    sideSource: row.side_source,
    duplicateOfTxnId: row.duplicate_of_txn_id,
    duplicateOfUploadId: row.duplicate_of_upload_id,
    voucherId: row.voucher_id,
    postedAt: row.posted_at ? new Date(row.posted_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

// Dates as text (no JS Date, no timezone); money is the NUMERIC string node-pg returns.
const TXN_SELECT = `SELECT t.id, t.upload_id, t.bank_account_id, ba.name AS bank_account_name, t.seq, t.page,
  to_char(t.txn_date, 'YYYY-MM-DD') AS txn_date, t.narration, t.reference, t.debit, t.credit, t.running_balance,
  t.confidence::text AS confidence, t.balance_mismatch, t.channel, t.detected_party_raw,
  t.detected_party_id, dp.name AS detected_party_name, t.assigned_party_id, ap.name AS assigned_party_name,
  t.assigned_by, ab.full_name AS assigned_by_name, t.assigned_at, t.assigned_rule_id, br.match_text AS assigned_rule_text, t.side, t.side_source,
  t.duplicate_of_txn_id, dt.upload_id AS duplicate_of_upload_id, t.voucher_id, t.posted_at, t.created_at
  FROM ${VISIBLE_TXNS}
  JOIN bank_accounts ba ON ba.id = t.bank_account_id
  LEFT JOIN statement_parties dp ON dp.id = t.detected_party_id
  LEFT JOIN statement_parties ap ON ap.id = t.assigned_party_id
  LEFT JOIN users ab ON ab.id = t.assigned_by
  LEFT JOIN statement_bank_rules br ON br.id = t.assigned_rule_id
  LEFT JOIN statement_txns dt ON dt.id = t.duplicate_of_txn_id`;

export async function findVisibleTxn(client: PoolClient, companyId: string, id: string): Promise<TxnRow | null> {
  const { rows } = await client.query<TxnDbRow>(`${TXN_SELECT} WHERE t.company_id = $1 AND t.id = $2`, [companyId, id]);
  return rows[0] ? mapTxn(rows[0]) : null;
}

export interface ListTxnsInput {
  companyId: string;
  filter: StatementTxnFilter;
  page: number;
  pageSize: number;
  /** Whitelisted by the service. */
  sort: 'txn_date' | 'amount' | 'confidence';
  sortDir: 'asc' | 'desc';
}

export async function listTxns(client: PoolClient, input: ListTxnsInput): Promise<{ rows: TxnRow[]; summary: { count: number; totalDebit: string; totalCredit: string; postedCount: number } }> {
  const where = buildTxnWhere(input.companyId, input.filter);
  const sortExpression = input.sort === 'txn_date' ? 't.txn_date' : input.sort === 'amount' ? 'COALESCE(t.debit, t.credit)' : 't.confidence';
  const { rows } = await client.query<TxnDbRow>(
    `${TXN_SELECT} ${where.sql}
      ORDER BY ${sortExpression} ${input.sortDir}, u.created_at ASC, t.seq ASC, t.id ASC
      LIMIT $${where.params.length + 1} OFFSET $${where.params.length + 2}`,
    [...where.params, input.pageSize, (input.page - 1) * input.pageSize],
  );
  const summary = await client.query<{ count: number; total_debit: string; total_credit: string; posted: number }>(
    `SELECT COUNT(*)::int AS count,
            COALESCE(SUM(t.debit), 0)::numeric(38,2)::text AS total_debit,
            COALESCE(SUM(t.credit), 0)::numeric(38,2)::text AS total_credit,
            COUNT(*) FILTER (WHERE t.voucher_id IS NOT NULL)::int AS posted
       FROM ${VISIBLE_TXNS} ${where.sql}`,
    where.params,
  );
  const sums = summary.rows[0];
  return {
    rows: rows.map(mapTxn),
    summary: {
      count: sums?.count ?? 0,
      totalDebit: sums?.total_debit ?? '0.00',
      totalCredit: sums?.total_credit ?? '0.00',
      postedCount: sums?.posted ?? 0,
    },
  };
}

export interface LockedTxn {
  id: string;
  assignedPartyId: string | null;
  isDuplicate: boolean;
  isPosted: boolean;
  debit: string | null;
  credit: string | null;
}

interface LockedDbRow {
  id: string;
  assigned_party_id: string | null;
  duplicate_of_txn_id: string | null;
  voucher_id: string | null;
  debit: string | null;
  credit: string | null;
}

// Row locks in id order (no deadlocks between two bulk actions), plus a SHARE
// lock on the upload so a concurrent discard cannot slip between the check and the write.
const LOCK_CLAUSE = 'ORDER BY t.id FOR UPDATE OF t FOR SHARE OF u';

function mapLocked(row: LockedDbRow): LockedTxn {
  return {
    id: row.id,
    assignedPartyId: row.assigned_party_id,
    isDuplicate: row.duplicate_of_txn_id !== null,
    isPosted: row.voucher_id !== null,
    debit: row.debit,
    credit: row.credit,
  };
}

/** Locks the selected ids that are visible. A missing id is simply absent from the result. */
export async function lockVisibleTxnsByIds(client: PoolClient, companyId: string, ids: string[]): Promise<LockedTxn[]> {
  const { rows } = await client.query<LockedDbRow>(
    `SELECT t.id, t.assigned_party_id, t.duplicate_of_txn_id, t.voucher_id, t.debit, t.credit
       FROM ${VISIBLE_TXNS} WHERE t.company_id = $1 AND t.id = ANY($2::uuid[]) ${LOCK_CLAUSE}`,
    [companyId, ids],
  );
  return rows.map(mapLocked);
}

/** Locks every row matching the filter (capped one past the 10,000 limit, so an oversized match cannot be mistaken for a smaller one). */
export async function lockVisibleTxnsByFilter(client: PoolClient, companyId: string, filter: StatementTxnFilter, limit: number): Promise<LockedTxn[]> {
  const where = buildTxnWhere(companyId, filter);
  const { rows } = await client.query<LockedDbRow>(
    `SELECT t.id, t.assigned_party_id, t.duplicate_of_txn_id, t.voucher_id, t.debit, t.credit
       FROM ${VISIBLE_TXNS} ${where.sql} ${LOCK_CLAUSE} LIMIT $${where.params.length + 1}`,
    [...where.params, limit],
  );
  return rows.map(mapLocked);
}

export interface MovedTxn {
  id: string;
  debit: string | null;
  credit: string | null;
}

export async function assignTxns(client: PoolClient, companyId: string, ids: string[], partyId: string, userId: string): Promise<MovedTxn[]> {
  const { rows } = await client.query<{ id: string; debit: string | null; credit: string | null }>(
    `UPDATE statement_txns
        SET assigned_party_id = $3, assigned_by = $4, assigned_at = now(), updated_at = now()
      WHERE company_id = $1 AND id = ANY($2::uuid[]) AND assigned_party_id IS NULL AND duplicate_of_txn_id IS NULL AND voucher_id IS NULL
      RETURNING id, debit, credit`,
    [companyId, ids, partyId, userId],
  );
  return rows;
}

export async function unassignTxns(client: PoolClient, companyId: string, ids: string[], fromPartyId: string): Promise<MovedTxn[]> {
  const { rows } = await client.query<{ id: string; debit: string | null; credit: string | null }>(
    `UPDATE statement_txns
        SET assigned_party_id = NULL, assigned_rule_id = NULL, assigned_by = NULL, assigned_at = NULL, updated_at = now()
      WHERE company_id = $1 AND id = ANY($2::uuid[]) AND assigned_party_id = $3 AND voucher_id IS NULL
      RETURNING id, debit, credit`,
    [companyId, ids, fromPartyId],
  );
  return rows;
}

export interface LockedSingleTxn {
  id: string;
  side: 'purchase' | 'sales';
  sideSource: 'auto' | 'user';
  isDebit: boolean;
  duplicateOfTxnId: string | null;
  isPosted: boolean;
}

/** Locks one visible row for a side change or a duplicate clear. */
export async function lockVisibleTxn(client: PoolClient, companyId: string, id: string): Promise<LockedSingleTxn | null> {
  const { rows } = await client.query<{
    id: string;
    side: 'purchase' | 'sales';
    side_source: 'auto' | 'user';
    is_debit: boolean;
    duplicate_of_txn_id: string | null;
    voucher_id: string | null;
  }>(
    `SELECT t.id, t.side, t.side_source, (t.debit IS NOT NULL) AS is_debit, t.duplicate_of_txn_id, t.voucher_id
       FROM ${VISIBLE_TXNS} WHERE t.company_id = $1 AND t.id = $2 ${LOCK_CLAUSE}`,
    [companyId, id],
  );
  const row = rows[0];
  return row
    ? {
        id: row.id,
        side: row.side,
        sideSource: row.side_source,
        isDebit: row.is_debit,
        duplicateOfTxnId: row.duplicate_of_txn_id,
        isPosted: row.voucher_id !== null,
      }
    : null;
}

export async function setTxnSide(client: PoolClient, companyId: string, id: string, side: 'purchase' | 'sales', sideSource: 'auto' | 'user'): Promise<void> {
  await client.query(`UPDATE statement_txns SET side = $3, side_source = $4, updated_at = now() WHERE id = $1 AND company_id = $2`, [
    id,
    companyId,
    side,
    sideSource,
  ]);
}

export async function clearTxnDuplicate(client: PoolClient, companyId: string, id: string): Promise<void> {
  await client.query(`UPDATE statement_txns SET duplicate_of_txn_id = NULL, updated_at = now() WHERE id = $1 AND company_id = $2`, [id, companyId]);
}

/** Merge: every row of the source party, whatever its upload's status (no visibility predicate on purpose). */
export async function countTxnsTouchingParty(client: PoolClient, companyId: string, partyId: string): Promise<number> {
  const { rows } = await client.query<{ count: number }>(
    `SELECT COUNT(*)::int AS count FROM statement_txns WHERE company_id = $1 AND (detected_party_id = $2 OR assigned_party_id = $2)`,
    [companyId, partyId],
  );
  return rows[0]?.count ?? 0;
}

/** Merge: `assigned_by` and `assigned_at` are kept — the human decision is unchanged. */
export async function repointTxnParty(client: PoolClient, companyId: string, fromId: string, toId: string): Promise<void> {
  await client.query(
    `UPDATE statement_txns SET detected_party_id = CASE WHEN detected_party_id = $2 THEN $3::uuid ELSE detected_party_id END,
                              assigned_party_id = CASE WHEN assigned_party_id = $2 THEN $3::uuid ELSE assigned_party_id END,
                              updated_at = now()
      WHERE company_id = $1 AND (detected_party_id = $2 OR assigned_party_id = $2)`,
    [companyId, fromId, toId],
  );
}

export interface SummaryCounts {
  totalCount: number;
  assignedCount: number;
  unassignedCount: number;
  unidentifiedUnassignedCount: number;
  duplicateCount: number;
  lowConfidenceUnassignedCount: number;
  assignedPurchaseTotal: string;
  assignedSalesTotal: string;
}

/** Every count is LIVE and uses the visible-txn predicate. */
export async function summaryCounts(client: PoolClient, companyId: string, bankAccountId: string | undefined): Promise<SummaryCounts> {
  const { rows } = await client.query<{
    total: number; assigned: number; unassigned: number; unidentified: number; duplicates: number; low: number; purchase: string; sales: string;
  }>(
    `SELECT COUNT(*) FILTER (WHERE t.duplicate_of_txn_id IS NULL)::int AS total,
            COUNT(*) FILTER (WHERE t.duplicate_of_txn_id IS NULL AND t.assigned_party_id IS NOT NULL)::int AS assigned,
            COUNT(*) FILTER (WHERE t.duplicate_of_txn_id IS NULL AND t.assigned_party_id IS NULL)::int AS unassigned,
            COUNT(*) FILTER (WHERE t.duplicate_of_txn_id IS NULL AND t.assigned_party_id IS NULL AND t.detected_party_id IS NULL)::int AS unidentified,
            COUNT(*) FILTER (WHERE t.duplicate_of_txn_id IS NOT NULL)::int AS duplicates,
            COUNT(*) FILTER (WHERE t.duplicate_of_txn_id IS NULL AND t.assigned_party_id IS NULL AND t.confidence < $3::numeric)::int AS low,
            COALESCE(SUM(COALESCE(t.debit, t.credit)) FILTER (WHERE t.assigned_party_id IS NOT NULL AND t.side = 'purchase'), 0)::numeric(38,2)::text AS purchase,
            COALESCE(SUM(COALESCE(t.debit, t.credit)) FILTER (WHERE t.assigned_party_id IS NOT NULL AND t.side = 'sales'), 0)::numeric(38,2)::text AS sales
       FROM ${VISIBLE_TXNS}
      WHERE t.company_id = $1 AND ($2::uuid IS NULL OR t.bank_account_id = $2)`,
    [companyId, bankAccountId ?? null, STATEMENT_LOW_CONFIDENCE],
  );
  const row = rows[0];
  return {
    totalCount: row?.total ?? 0,
    assignedCount: row?.assigned ?? 0,
    unassignedCount: row?.unassigned ?? 0,
    unidentifiedUnassignedCount: row?.unidentified ?? 0,
    duplicateCount: row?.duplicates ?? 0,
    lowConfidenceUnassignedCount: row?.low ?? 0,
    assignedPurchaseTotal: row?.purchase ?? '0.00',
    assignedSalesTotal: row?.sales ?? '0.00',
  };
}

// ------------------------------------------------------------------- T-0803

/** Rows of an upload that are posted to the books (blocks discard, D7). Every row, whatever the upload's status. */
export async function countPostedForUpload(client: PoolClient, companyId: string, uploadId: string): Promise<number> {
  const { rows } = await client.query<{ count: number }>(
    `SELECT COUNT(*)::int AS count FROM statement_txns WHERE company_id = $1 AND upload_id = $2 AND voucher_id IS NOT NULL`,
    [companyId, uploadId],
  );
  return rows[0]?.count ?? 0;
}

/** Posted rows assigned to a statement party (blocks re-link, unlink and merge, D7). */
export async function countPostedForParty(client: PoolClient, companyId: string, partyId: string): Promise<number> {
  const { rows } = await client.query<{ count: number }>(
    `SELECT COUNT(*)::int AS count FROM statement_txns WHERE company_id = $1 AND assigned_party_id = $2 AND voucher_id IS NOT NULL`,
    [companyId, partyId],
  );
  return rows[0]?.count ?? 0;
}

// ------------------------------------------------------------------- T-1607

/** One visible, non-duplicate statement line for bank reconciliation (banking reads these through the statement service only). */
export interface ReconTxnRow {
  txnId: string;
  bankAccountId: string;
  date: string;
  narration: string;
  reference: string | null;
  debit: string | null;
  credit: string | null;
  runningBalance: string | null;
  uploadId: string;
  seq: number;
  channel: string;
  voucherId: string | null;
}

const RECON_SELECT = `SELECT t.id::text AS "txnId", t.bank_account_id::text AS "bankAccountId", to_char(t.txn_date, 'YYYY-MM-DD') AS date, t.narration, t.reference, t.debit::text AS debit, t.credit::text AS credit,
       t.running_balance::text AS "runningBalance", t.upload_id::text AS "uploadId", t.seq, t.channel, t.voucher_id::text AS "voucherId"
  FROM ${VISIBLE_TXNS}`;

/** Lines of one bank account on or before `to` (and on or after `from`), or exactly `txnIds`; duplicates are left out. Oldest first, capped. */
export async function listReconTxns(
  client: PoolClient,
  companyId: string,
  bankAccountId: string | null,
  opts: { to?: string; from?: string; txnIds?: string[]; limit?: number; lock?: boolean },
): Promise<ReconTxnRow[]> {
  const params: unknown[] = [companyId, bankAccountId];
  const where = ['t.company_id = $1', '($2::uuid IS NULL OR t.bank_account_id = $2::uuid)', 't.duplicate_of_txn_id IS NULL'];
  if (opts.to) {
    params.push(opts.to);
    where.push(`t.txn_date <= $${params.length}::date`);
  }
  if (opts.from) {
    params.push(opts.from);
    where.push(`t.txn_date >= $${params.length}::date`);
  }
  if (opts.txnIds) {
    params.push(opts.txnIds);
    where.push(`t.id = ANY($${params.length}::uuid[])`);
  }
  const limit = opts.limit ? ` LIMIT ${Math.trunc(opts.limit)}` : '';
  const lock = opts.lock ? ' FOR UPDATE OF t' : '';
  const { rows } = await client.query<ReconTxnRow & { seq: number }>(
    `${RECON_SELECT} WHERE ${where.join(' AND ')} ORDER BY t.txn_date, u.parsed_at, t.seq, t.id${limit}${lock}`,
    params,
  );
  return rows.map((r) => ({ ...r, seq: Number(r.seq) }));
}

/** The running balance of the last visible, non-duplicate line on or before `asOf` (by date, then the upload's parse time, then seq); null when none or it has none. */
export async function findClosingBalance(client: PoolClient, companyId: string, bankAccountId: string, asOf: string): Promise<string | null> {
  const { rows } = await client.query<{ balance: string | null }>(
    `SELECT t.running_balance::text AS balance FROM ${VISIBLE_TXNS}
      WHERE t.company_id = $1 AND t.bank_account_id = $2 AND t.duplicate_of_txn_id IS NULL AND t.txn_date <= $3::date
      ORDER BY t.txn_date DESC, u.parsed_at DESC, t.seq DESC, t.id DESC LIMIT 1`,
    [companyId, bankAccountId, asOf],
  );
  return rows[0]?.balance ?? null;
}

/** Latest line date of an account's visible lines (the reconciliation account list). */
export async function findLatestTxnDate(client: PoolClient, companyId: string, bankAccountIds: string[]): Promise<Map<string, string>> {
  if (bankAccountIds.length === 0) return new Map();
  const { rows } = await client.query<{ id: string; d: string }>(
    `SELECT t.bank_account_id::text AS id, to_char(max(t.txn_date), 'YYYY-MM-DD') AS d FROM ${VISIBLE_TXNS}
      WHERE t.company_id = $1 AND t.bank_account_id = ANY($2::uuid[]) AND t.duplicate_of_txn_id IS NULL GROUP BY 1`,
    [companyId, bankAccountIds],
  );
  return new Map(rows.map((r) => [r.id, r.d]));
}

/** T-2003: visible, non-duplicate lines dated in the range that are not posted to the books. */
export async function countUnpostedInRange(client: PoolClient, companyId: string, from: string, to: string): Promise<{ count: number; amount: string }> {
  const { rows } = await client.query<{ count: number; amount: string }>(
    `SELECT COUNT(*)::int AS count, COALESCE(SUM(COALESCE(t.debit, t.credit)), 0)::numeric(38,2)::text AS amount
       FROM ${VISIBLE_TXNS}
      WHERE t.company_id = $1 AND t.duplicate_of_txn_id IS NULL AND t.voucher_id IS NULL AND t.txn_date BETWEEN $2::date AND $3::date`,
    [companyId, from, to],
  );
  return rows[0] ?? { count: 0, amount: '0.00' };
}
