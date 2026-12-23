import type { PoolClient } from 'pg';

import { VISIBLE_TXNS } from './statement.txns.repository.js';

/** T-2004: statement lines totalled per group and side, in one aggregate. Hidden and duplicate lines are left out. */
export interface CategoryTotalsRow {
  groupId: string | null;
  name: string | null;
  side: 'purchase' | 'sales' | null;
  partyName: string | null;
  ledgerName: string | null;
  transactions: number;
  posted: number;
  payments: string;
  receipts: string;
}

export async function categoryTotals(
  client: PoolClient,
  companyId: string,
  range: { dateFrom: string; dateTo: string; bankAccountId?: string | undefined },
): Promise<CategoryTotalsRow[]> {
  const { rows } = await client.query<CategoryTotalsRow>(
    `SELECT s.group_id AS "groupId", sp.name, s.side, mp.name AS "partyName", lg.name AS "ledgerName",
            s.transactions, s.posted, s.payments::text AS payments, s.receipts::text AS receipts
       FROM (
         SELECT t.assigned_party_id AS group_id,
                CASE WHEN t.assigned_party_id IS NULL THEN NULL
                     ELSE COALESCE(t.side::text, CASE WHEN t.debit IS NOT NULL THEN 'purchase' ELSE 'sales' END) END AS side,
                count(*)::int AS transactions, count(t.voucher_id)::int AS posted,
                COALESCE(sum(t.debit), 0)::numeric(38,2) AS payments, COALESCE(sum(t.credit), 0)::numeric(38,2) AS receipts
           FROM ${VISIBLE_TXNS}
          WHERE t.company_id = $1 AND t.duplicate_of_txn_id IS NULL AND t.txn_date BETWEEN $2::date AND $3::date
            AND ($4::uuid IS NULL OR t.bank_account_id = $4::uuid)
          GROUP BY 1, 2
       ) s
       LEFT JOIN statement_parties sp ON sp.id = s.group_id AND sp.company_id = $1
       LEFT JOIN parties mp ON mp.id = sp.party_id AND mp.company_id = $1
       LEFT JOIN ledgers lg ON lg.id = sp.ledger_id AND lg.company_id = $1`,
    [companyId, range.dateFrom, range.dateTo, range.bankAccountId ?? null],
  );
  return rows;
}
