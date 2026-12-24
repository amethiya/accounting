import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import { addDays } from '../../modules/accounting/accounting.rules.js';
import * as masters from '../../modules/masters/masters.service.js';

/**
 * T-0803 — demo statement rows for Demo Company A, ready to post: 20 rows
 * (19 assigned, plus the duplicate, which cannot be assigned) over two uploads of one bank account, covering every case the preview
 * reports:
 *
 *   16 eligible (8 payments, 8 receipts) + 2 flagged (one balance mismatch, one
 *   low confidence) + 1 duplicate + 1 row dated inside the locked period.
 *
 * Statement parties are linked to two Masters parties, so every eligible row
 * has a control ledger. Idempotent: skipped once the first upload exists.
 * Inserts rows directly (the extracted columns are insert-only data), as the
 * owner role, in one transaction.
 */

const BANK_NAME = 'Demo Current Account';
const UPLOAD_NAMES = ['demo-posting-april.csv', 'demo-posting-may.csv'] as const;

interface RowSpec {
  upload: 0 | 1;
  /** Offset in days after the lock (or before it, for the locked row). */
  kind: 'eligible' | 'flagged_mismatch' | 'flagged_low' | 'duplicate' | 'locked';
  debit: boolean;
  amount: string;
  party: 0 | 1;
}

function specs(): RowSpec[] {
  const out: RowSpec[] = [];
  const amounts = ['1250.00', '830.50', '12000.00', '455.25', '9800.00', '3100.75', '640.00', '22000.00'];
  for (let i = 0; i < 16; i += 1) {
    out.push({ upload: i < 8 ? 0 : 1, kind: 'eligible', debit: i % 2 === 0, amount: amounts[i % 8]!, party: i % 3 === 0 ? 0 : 1 });
  }
  out.push({ upload: 0, kind: 'flagged_mismatch', debit: true, amount: '777.00', party: 0 });
  out.push({ upload: 1, kind: 'flagged_low', debit: false, amount: '1500.00', party: 1 });
  out.push({ upload: 1, kind: 'duplicate', debit: true, amount: amounts[0]!, party: 0 });
  out.push({ upload: 0, kind: 'locked', debit: false, amount: '5000.00', party: 1 });
  return out;
}

const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
const key = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export async function seedStatementPostingDemo(pool: Pool, companyId: string, userId: string): Promise<{ txns: number } | null> {
  const client = await pool.connect();
  try {
    const existing = await client.query('SELECT 1 FROM statement_uploads WHERE company_id = $1 AND original_filename = $2', [companyId, UPLOAD_NAMES[0]]);
    if (existing.rowCount && existing.rowCount > 0) return null;
    await client.query('BEGIN');
    try {
      const count = await seed(client, companyId, userId);
      await client.query('COMMIT');
      return { txns: count };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  } finally {
    client.release();
  }
}

async function seed(client: PoolClient, companyId: string, userId: string): Promise<number> {
  const actor = { userId };
  const bank = await masters.createBankAccount(
    client,
    companyId,
    { name: BANK_NAME, bankName: 'Demo Bank', accountNumber: '50100000012345', ifsc: 'HDFC0001234', branch: 'Demo Branch' },
    actor,
  );
  const mastersParties = [
    await masters.createParty(client, companyId, { name: 'Acme Traders Pvt Ltd', partyType: 'both', stateCode: '27' }, actor),
    await masters.createParty(client, companyId, { name: 'Bharat Suppliers', partyType: 'supplier', stateCode: '27' }, actor),
  ];
  const statementParties: string[] = [];
  for (const p of mastersParties) {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO statement_parties (company_id, name, name_key, party_id, link_source, origin)
       VALUES ($1, $2, $3, $4, 'user', 'manual') RETURNING id`,
      [companyId, p.name, key(p.name), p.id],
    );
    statementParties.push(rows[0]!.id);
  }

  const { rows: settingsRows } = await client.query<{ books_start_date: string; locked_through: string | null }>(
    `SELECT books_start_date::text AS books_start_date, locked_through::text AS locked_through FROM accounting_settings WHERE company_id = $1`,
    [companyId],
  );
  const settings = settingsRows[0];
  if (!settings) throw new Error('Demo company has no accounting settings; seed accounting first.');
  const afterLock = settings.locked_through ?? settings.books_start_date;

  const uploadIds: string[] = [];
  for (const name of UPLOAD_NAMES) {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO statement_uploads (company_id, bank_account_id, file_key, original_filename, file_size_bytes, file_sha256, file_type, status, uploaded_by, parsed_at, row_count)
       VALUES ($1, $2, $3, $4, 1024, $5, 'csv', 'parsed', $6, now(), 0) RETURNING id`,
      [companyId, bank.id, `demo/${name}`, name, sha(`${companyId}:${name}`), userId],
    );
    uploadIds.push(rows[0]!.id);
    // Created apart in time so "upload order" is stable.
    await client.query(`SELECT pg_sleep(0.01)`);
  }

  const seqs = [0, 0];
  const ids = new Map<number, string>();
  const rows = specs();
  let i = 0;
  for (const spec of rows) {
    const date = spec.kind === 'locked' ? addDays(settings.books_start_date, 3) : addDays(afterLock, 10 + i * 7);
    i += 1;
    seqs[spec.upload] = (seqs[spec.upload] ?? 0) + 1;
    const seq = seqs[spec.upload]!;
    const duplicateOf = spec.kind === 'duplicate' ? ids.get(0) ?? null : null;
    const { rows: inserted } = await client.query<{ id: string }>(
      `INSERT INTO statement_txns
         (company_id, upload_id, bank_account_id, seq, page, txn_date, narration, reference, debit, credit, confidence, balance_mismatch,
          channel, side, assigned_party_id, assigned_by, assigned_at, duplicate_of_txn_id)
       VALUES ($1, $2, $3, $4, 1, $5, $6, $7, $8, $9, $10, $11, 'neft', $12, $13, $14, CASE WHEN $13::uuid IS NULL THEN NULL ELSE now() END, $15)
       RETURNING id`,
      [
        companyId,
        uploadIds[spec.upload],
        bank.id,
        seq,
        date,
        `NEFT ${spec.debit ? 'to' : 'from'} ${statementParties[spec.party] === statementParties[0] ? 'ACME TRADERS' : 'BHARAT SUPPLIERS'} ref ${i}`,
        `REF${String(i).padStart(4, '0')}`,
        spec.debit ? spec.amount : null,
        spec.debit ? null : spec.amount,
        spec.kind === 'flagged_low' ? '0.5500' : '0.9800',
        spec.kind === 'flagged_mismatch',
        spec.debit ? 'purchase' : 'sales',
        // A duplicate cannot be assigned (statement_txns_assigned_not_duplicate_chk): it stays unassigned.
        duplicateOf === null ? statementParties[spec.party] : null,
        duplicateOf === null ? userId : null,
        duplicateOf,
      ],
    );
    ids.set(i - 1, inserted[0]!.id);
  }
  await client.query(`UPDATE statement_uploads u SET row_count = (SELECT count(*) FROM statement_txns t WHERE t.upload_id = u.id) WHERE u.company_id = $1`, [companyId]);
  return rows.length;
}

// ------------------------------------------------------------------- T-0804

const SETTLE_UPLOAD = 'demo-settle-ledger.csv';

/**
 * T-0804 — statement parties settled to a ledger: "Bank Charges" to the Bank
 * Charges expense ledger and "ATM Cash" to Cash, with four assigned, unposted
 * rows on the demo bank account (three debits, one credit). The Cash rows post
 * as contra. Needs `seedStatementPostingDemo` first (it creates the bank
 * account). Idempotent: skipped once its upload exists.
 */
export async function seedStatementSettleDemo(pool: Pool, companyId: string, userId: string): Promise<{ txns: number } | null> {
  const client = await pool.connect();
  try {
    const done = await client.query('SELECT 1 FROM statement_uploads WHERE company_id = $1 AND original_filename = $2', [companyId, SETTLE_UPLOAD]);
    if (done.rowCount && done.rowCount > 0) return null;
    const bank = await client.query<{ id: string }>('SELECT id FROM bank_accounts WHERE company_id = $1 AND name = $2', [companyId, BANK_NAME]);
    const bankId = bank.rows[0]?.id;
    if (!bankId) return null;
    const ledgerOf = async (name: string): Promise<string> => {
      const { rows } = await client.query<{ id: string }>('SELECT id FROM ledgers WHERE company_id = $1 AND lower(name) = lower($2)', [companyId, name]);
      const id = rows[0]?.id;
      if (!id) throw new Error(`Ledger "${name}" is missing; seed the masters defaults first.`);
      return id;
    };
    const { rows: settingsRows } = await client.query<{ books_start_date: string; locked_through: string | null }>(
      `SELECT books_start_date::text AS books_start_date, locked_through::text AS locked_through FROM accounting_settings WHERE company_id = $1`,
      [companyId],
    );
    const settings = settingsRows[0];
    if (!settings) return null;
    const afterLock = settings.locked_through ?? settings.books_start_date;

    await client.query('BEGIN');
    try {
      const parties: Array<{ name: string; ledger: string }> = [
        { name: 'Bank Charges', ledger: await ledgerOf('Bank Charges') },
        { name: 'ATM Cash', ledger: await ledgerOf('Cash') },
      ];
      const partyIds: string[] = [];
      for (const p of parties) {
        const { rows } = await client.query<{ id: string }>(
          `INSERT INTO statement_parties (company_id, name, name_key, ledger_id, origin) VALUES ($1, $2, $3, $4, 'manual') RETURNING id`,
          [companyId, p.name, key(p.name), p.ledger],
        );
        partyIds.push(rows[0]!.id);
      }
      const upload = await client.query<{ id: string }>(
        `INSERT INTO statement_uploads (company_id, bank_account_id, file_key, original_filename, file_size_bytes, file_sha256, file_type, status, uploaded_by, parsed_at, row_count)
         VALUES ($1, $2, $3, $4, 1024, $5, 'csv', 'parsed', $6, now(), 4) RETURNING id`,
        [companyId, bankId, `demo/${SETTLE_UPLOAD}`, SETTLE_UPLOAD, sha(`${companyId}:${SETTLE_UPLOAD}`), userId],
      );
      const uploadId = upload.rows[0]!.id;
      const rows: Array<{ party: 0 | 1; debit: boolean; amount: string; narration: string }> = [
        { party: 0, debit: true, amount: '118.00', narration: 'SMS ALERT CHARGES QTR' },
        { party: 0, debit: true, amount: '59.00', narration: 'CHQ BOOK ISSUE CHARGES' },
        { party: 1, debit: true, amount: '5000.00', narration: 'ATM CASH WDL' },
        { party: 1, debit: false, amount: '2000.00', narration: 'CASH DEPOSIT' },
      ];
      let seq = 0;
      for (const row of rows) {
        seq += 1;
        await client.query(
          `INSERT INTO statement_txns
             (company_id, upload_id, bank_account_id, seq, page, txn_date, narration, reference, debit, credit, confidence, balance_mismatch,
              channel, side, assigned_party_id, assigned_by, assigned_at)
           VALUES ($1, $2, $3, $4, 1, $5, $6, $7, $8, $9, '0.9800', false, 'other', $10, $11, $12, now())`,
          [
            companyId,
            uploadId,
            bankId,
            seq,
            addDays(afterLock, 12 + seq * 7),
            row.narration,
            `SET${String(seq).padStart(4, '0')}`,
            row.debit ? row.amount : null,
            row.debit ? null : row.amount,
            row.debit ? 'purchase' : 'sales',
            partyIds[row.party],
            userId,
          ],
        );
      }
      await client.query('COMMIT');
      return { txns: rows.length };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  } finally {
    client.release();
  }
}
