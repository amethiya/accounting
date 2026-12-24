import type { BankRuleCondition, BankRuleLine } from '@books/shared';
import type { PoolClient } from 'pg';

import { VISIBLE_TXNS } from './statement.txns.repository.js';

/** Data access for bank rules (T-5501). Data access only. */

export interface BankRuleRow extends BankRuleCondition {
  id: string;
  bankAccountName: string | null;
  status: 'active' | 'paused';
  statementPartyId: string;
  statementPartyName: string;
  partyId: string | null;
  partyName: string | null;
  partyActive: boolean | null;
  ledgerId: string | null;
  ledgerName: string | null;
  ledgerActive: boolean | null;
  filledCount: number;
  lastFilledOn: string | null;
  createdAt: string;
}

export async function listRules(client: PoolClient, companyId: string, id?: string): Promise<BankRuleRow[]> {
  const { rows } = await client.query<Omit<BankRuleRow, 'createdAt'> & { createdAt: Date }>(
    `SELECT r.id, r.match_text AS "matchText", r.direction, r.bank_account_id AS "bankAccountId", ba.name AS "bankAccountName",
            r.amount_min::text AS "amountMin", r.amount_max::text AS "amountMax", r.status,
            p.id AS "statementPartyId", p.name AS "statementPartyName",
            p.party_id AS "partyId", mp.name AS "partyName", mp.status = 'active' AS "partyActive",
            p.ledger_id AS "ledgerId", lg.name AS "ledgerName", lg.status = 'active' AS "ledgerActive",
            COALESCE(f.n, 0)::int AS "filledCount", f.last AS "lastFilledOn", r.created_at AS "createdAt"
       FROM statement_bank_rules r
       JOIN statement_parties p ON p.id = r.statement_party_id AND p.company_id = r.company_id
       LEFT JOIN bank_accounts ba ON ba.id = r.bank_account_id AND ba.company_id = r.company_id
       LEFT JOIN parties mp ON mp.id = p.party_id AND mp.company_id = r.company_id
       LEFT JOIN ledgers lg ON lg.id = p.ledger_id AND lg.company_id = r.company_id
       LEFT JOIN (SELECT t.assigned_rule_id AS rule_id, COUNT(*) AS n, to_char(max(t.assigned_at), 'YYYY-MM-DD') AS last
                    FROM ${VISIBLE_TXNS} WHERE t.company_id = $1 AND t.assigned_rule_id IS NOT NULL GROUP BY 1) f ON f.rule_id = r.id
      WHERE r.company_id = $1 AND r.status <> 'removed' AND ($2::uuid IS NULL OR r.id = $2)
      ORDER BY r.created_at DESC, r.id`,
    [companyId, id ?? null],
  );
  return rows.map((r) => ({ ...r, createdAt: new Date(r.createdAt).toISOString() }));
}

export interface RuleValues extends BankRuleCondition {
  matchKey: string;
  statementPartyId: string;
}

/** The rule that already stands for the same words and conditions. */
export async function findSameRule(client: PoolClient, companyId: string, v: Omit<RuleValues, 'statementPartyId'>, exceptId?: string): Promise<BankRuleRow | null> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT id FROM statement_bank_rules
      WHERE company_id = $1 AND status <> 'removed' AND match_key = $2 AND direction = $3
        AND bank_account_id IS NOT DISTINCT FROM $4::uuid AND amount_min IS NOT DISTINCT FROM $5::numeric AND amount_max IS NOT DISTINCT FROM $6::numeric
        AND ($7::uuid IS NULL OR id <> $7)`,
    [companyId, v.matchKey, v.direction, v.bankAccountId, v.amountMin, v.amountMax, exceptId ?? null],
  );
  return rows[0] ? ((await listRules(client, companyId, rows[0].id))[0] ?? null) : null;
}

export async function insertRule(client: PoolClient, companyId: string, userId: string, v: RuleValues): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO statement_bank_rules (company_id, match_text, match_key, direction, bank_account_id, amount_min, amount_max, statement_party_id, created_by, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9) RETURNING id`,
    [companyId, v.matchText, v.matchKey, v.direction, v.bankAccountId, v.amountMin, v.amountMax, v.statementPartyId, userId],
  );
  return rows[0]!.id;
}

export async function updateRule(client: PoolClient, companyId: string, id: string, userId: string, v: RuleValues): Promise<void> {
  await client.query(
    `UPDATE statement_bank_rules
        SET match_text = $3, match_key = $4, direction = $5, bank_account_id = $6, amount_min = $7, amount_max = $8, statement_party_id = $9, updated_by = $10, updated_at = now()
      WHERE company_id = $1 AND id = $2`,
    [companyId, id, v.matchText, v.matchKey, v.direction, v.bankAccountId, v.amountMin, v.amountMax, v.statementPartyId, userId],
  );
}

export async function setRuleStatus(client: PoolClient, companyId: string, id: string, userId: string, status: 'active' | 'paused' | 'removed'): Promise<void> {
  await client.query(`UPDATE statement_bank_rules SET status = $3, updated_by = $4, updated_at = now() WHERE company_id = $1 AND id = $2`, [companyId, id, status, userId]);
}

/** Merge: rules of the merged name follow it to the one that stays. */
export async function repointRules(client: PoolClient, companyId: string, fromId: string, toId: string): Promise<void> {
  await client.query(`UPDATE statement_bank_rules SET statement_party_id = $3, updated_at = now() WHERE company_id = $1 AND statement_party_id = $2`, [companyId, fromId, toId]);
}

export interface WaitingLine extends BankRuleLine {
  id: string;
  txnDate: string;
}

/** Lines nobody has added against a party yet, newest first. */
export async function listWaitingLines(client: PoolClient, companyId: string, lock = false): Promise<WaitingLine[]> {
  const { rows } = await client.query<WaitingLine>(
    `SELECT t.id, to_char(t.txn_date, 'YYYY-MM-DD') AS "txnDate", t.bank_account_id AS "bankAccountId", t.narration, t.reference,
            t.detected_party_raw AS "partyRaw", t.debit::text AS debit, t.credit::text AS credit
       FROM ${VISIBLE_TXNS}
      WHERE t.company_id = $1 AND t.assigned_party_id IS NULL AND t.duplicate_of_txn_id IS NULL AND t.voucher_id IS NULL
      ORDER BY t.txn_date DESC, t.id${lock ? ' FOR UPDATE OF t FOR SHARE OF u' : ''}`,
    [companyId],
  );
  return rows;
}

/** Fills the lines in. Never touches a line that somebody has added or posted meanwhile. */
export async function assignByRule(client: PoolClient, companyId: string, ids: string[], rule: { id: string; statementPartyId: string }, userId: string): Promise<number> {
  const result = await client.query(
    `UPDATE statement_txns
        SET assigned_party_id = $3, assigned_rule_id = $4, assigned_by = $5, assigned_at = now(), updated_at = now()
      WHERE company_id = $1 AND id = ANY($2::uuid[]) AND assigned_party_id IS NULL AND duplicate_of_txn_id IS NULL AND voucher_id IS NULL`,
    [companyId, ids, rule.statementPartyId, rule.id, userId],
  );
  return result.rowCount ?? 0;
}

