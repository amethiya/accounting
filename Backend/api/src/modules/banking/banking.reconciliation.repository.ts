import type { BankingDocType, ReconMatchMethod } from '@books/shared';
import type { PoolClient } from 'pg';

/**
 * T-1607: data access for the reconciliation tables (`bank_recon_matches`, `bank_recon_match_entries`, T-1601) and the
 * banking document columns reconciliation reads. Every statement is scoped by `company_id`. Never DELETEs: an undo is an
 * UPDATE (BKS01 guards the tables). Business rules live in the services. Vouchers and statement lines are read through
 * the accounting and statement SERVICES, never here.
 */

/** One live entry of a live match, with its match header. */
export interface LiveEntryRow {
  matchId: string;
  bankAccountId: string;
  method: ReconMatchMethod;
  clearedOn: string;
  createdBy: string;
  createdAt: string;
  kind: 'book' | 'statement';
  voucherId: string | null;
  txnId: string | null;
  /** Signed snapshot, money in positive. */
  amount: string;
}

const ENTRY_SELECT = `SELECT m.id::text AS "matchId", m.bank_account_id::text AS "bankAccountId", m.method::text AS method, m.cleared_on::text AS "clearedOn",
       m.created_by::text AS "createdBy", to_char(m.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
       e.kind::text AS kind, e.voucher_id::text AS "voucherId", e.statement_txn_id::text AS "txnId", e.amount::text AS amount
  FROM bank_recon_matches m JOIN bank_recon_match_entries e ON e.company_id = m.company_id AND e.match_id = m.id AND e.live`;

/** Serialises reconciliation writes on one bank account (D5): the lock is held to the end of the transaction. */
export async function lockAccount(client: PoolClient, companyId: string, bankAccountId: string): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`bank-recon:${companyId}:${bankAccountId}`]);
}

/** Every live entry of the account's live matches. */
export async function listLiveEntries(client: PoolClient, companyId: string, bankAccountId: string): Promise<LiveEntryRow[]> {
  const { rows } = await client.query<LiveEntryRow>(
    `${ENTRY_SELECT} WHERE m.company_id = $1 AND m.bank_account_id = $2 AND m.status = 'live' ORDER BY m.cleared_on, m.created_at, m.id`,
    [companyId, bankAccountId],
  );
  return rows;
}

/**
 * Live entries of the live matches that cover a banking CHEQUE document's voucher (any account): what the cheque register
 * needs to decide whether a match has gone stale. Narrower than every match of the company, which keeps the register cheap.
 */
export async function listLiveChequeMatchEntries(client: PoolClient, companyId: string): Promise<LiveEntryRow[]> {
  const { rows } = await client.query<LiveEntryRow>(
    `${ENTRY_SELECT}
      WHERE m.company_id = $1 AND m.status = 'live'
        AND EXISTS (SELECT 1 FROM bank_recon_match_entries ce JOIN banking_documents d ON d.company_id = ce.company_id AND d.voucher_id = ce.voucher_id
                     WHERE ce.company_id = m.company_id AND ce.match_id = m.id AND ce.live AND ce.kind = 'book' AND d.cheque_number IS NOT NULL)
      ORDER BY m.cleared_on, m.created_at, m.id`,
    [companyId],
  );
  return rows;
}

/** Of these statement lines, the ones in a live explicit match (the statement posting guard, D8). */
export async function listLiveMatchedTxnIds(client: PoolClient, companyId: string, txnIds: string[]): Promise<string[]> {
  if (txnIds.length === 0) return [];
  const { rows } = await client.query<{ id: string }>(
    `SELECT e.statement_txn_id::text AS id FROM bank_recon_match_entries e
       JOIN bank_recon_matches m ON m.company_id = e.company_id AND m.id = e.match_id AND m.status = 'live'
      WHERE e.company_id = $1 AND e.kind = 'statement' AND e.live AND e.statement_txn_id = ANY($2::uuid[])`,
    [companyId, txnIds],
  );
  return rows.map((r) => r.id);
}

export interface NewMatch {
  bankAccountId: string;
  method: ReconMatchMethod;
  clearedOn: string;
  bookTotal: string;
  statementTotal: string | null;
  createdBy: string;
}

export interface NewMatchEntry {
  kind: 'book' | 'statement';
  voucherId: string | null;
  txnId: string | null;
  amount: string;
}

/** One match with its entries, written together. Totals are checked by the table (book = statement unless `manual_date`). */
export async function insertMatch(client: PoolClient, companyId: string, m: NewMatch, entries: NewMatchEntry[]): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO bank_recon_matches (company_id, bank_account_id, method, cleared_on, book_total, statement_total, created_by)
     VALUES ($1, $2, $3::bank_recon_method, $4::date, $5::numeric, $6::numeric, $7) RETURNING id::text AS id`,
    [companyId, m.bankAccountId, m.method, m.clearedOn, m.bookTotal, m.statementTotal, m.createdBy],
  );
  const id = rows[0]!.id;
  for (const e of entries) {
    await client.query(
      `INSERT INTO bank_recon_match_entries (company_id, match_id, bank_account_id, kind, voucher_id, statement_txn_id, amount)
       VALUES ($1, $2, $3, $4::bank_recon_entry_kind, $5, $6, $7::numeric)`,
      [companyId, id, m.bankAccountId, e.kind, e.voucherId, e.txnId, e.amount],
    );
  }
  return id;
}

/** The latest `cleared_on` of each account's live matches. */
export async function listLastClearedOn(client: PoolClient, companyId: string, bankAccountIds: string[]): Promise<Map<string, string>> {
  if (bankAccountIds.length === 0) return new Map();
  const { rows } = await client.query<{ id: string; d: string }>(
    `SELECT bank_account_id::text AS id, max(cleared_on)::text AS d FROM bank_recon_matches
      WHERE company_id = $1 AND status = 'live' AND bank_account_id = ANY($2::uuid[]) GROUP BY 1`,
    [companyId, bankAccountIds],
  );
  return new Map(rows.map((r) => [r.id, r.d]));
}

/** Banking documents reached through a voucher (the voucher itself or a bounce voucher): what a book entry shows. */
export interface VoucherDocumentRow {
  voucherId: string;
  documentId: string;
  docType: BankingDocType;
  chequeNumber: string | null;
  instrumentReference: string | null;
}

export async function listDocumentsByVoucherIds(client: PoolClient, companyId: string, voucherIds: string[]): Promise<VoucherDocumentRow[]> {
  if (voucherIds.length === 0) return [];
  const { rows } = await client.query<VoucherDocumentRow>(
    `SELECT v.vid::text AS "voucherId", d.id::text AS "documentId", d.doc_type::text AS "docType", d.cheque_number AS "chequeNumber", d.instrument_reference AS "instrumentReference"
       FROM banking_documents d
       JOIN LATERAL (VALUES (d.voucher_id), (d.bounce_voucher_id)) AS v(vid) ON v.vid IS NOT NULL
      WHERE d.company_id = $1 AND v.vid = ANY($2::uuid[])`,
    [companyId, voucherIds],
  );
  return rows;
}

/** A draft or posted banking document already created from this statement line (a second one would book the money twice). */
export async function findOpenDocumentForTxn(client: PoolClient, companyId: string, txnId: string): Promise<string | null> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT id::text AS id FROM banking_documents WHERE company_id = $1 AND statement_txn_id = $2 AND status IN ('draft','posted','bounced') LIMIT 1`,
    [companyId, txnId],
  );
  return rows[0]?.id ?? null;
}

/** One match of this account by id (any status), locked for the undo. */
export async function findMatchForUpdate(client: PoolClient, companyId: string, bankAccountId: string, matchId: string): Promise<{ id: string; status: string; method: ReconMatchMethod; clearedOn: string } | null> {
  const { rows } = await client.query<{ id: string; status: string; method: ReconMatchMethod; clearedOn: string }>(
    `SELECT id::text AS id, status::text AS status, method::text AS method, cleared_on::text AS "clearedOn" FROM bank_recon_matches
      WHERE company_id = $1 AND bank_account_id = $2 AND id = $3 FOR UPDATE`,
    [companyId, bankAccountId, matchId],
  );
  return rows[0] ?? null;
}

/** Undo: the match becomes `undone` and its entries stop being live (an UPDATE; nothing is deleted). */
export async function markUndone(client: PoolClient, companyId: string, matchId: string, userId: string, reason: string | null): Promise<void> {
  await client.query(`UPDATE bank_recon_match_entries SET live = false WHERE company_id = $1 AND match_id = $2`, [companyId, matchId]);
  await client.query(
    `UPDATE bank_recon_matches SET status = 'undone', undone_by = $3, undone_at = now(), undo_reason = $4 WHERE company_id = $1 AND id = $2`,
    [companyId, matchId, userId, reason],
  );
}
