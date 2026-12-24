import type { AllocationTargetType, SmallBalanceSide } from '@books/shared';
import type { PoolClient } from 'pg';

/** SQL for small balances cleared together (T-5503). Company filter on every statement; dates and numerics as text. */

export interface WriteOffItem {
  targetType: AllocationTargetType;
  targetId: string;
  number: string;
  amount: string;
}

export interface WriteOffRow {
  id: string;
  side: SmallBalanceSide;
  partyName: string;
  date: string;
  ledgerId: string;
  amount: string;
  voucherId: string;
  items: WriteOffItem[];
}

/** One writer at a time per company, so the same balance is never cleared twice. Released at commit. */
export async function lockCompany(client: PoolClient, companyId: string): Promise<void> {
  await client.query(`SELECT pg_advisory_xact_lock(hashtextextended('small-balances:' || $1, 0))`, [companyId]);
}

export async function list(
  client: PoolClient,
  companyId: string,
  f: { id?: string; clientRef?: string; voucherId?: string; side?: SmallBalanceSide; targetIds?: string[]; limit?: number },
): Promise<WriteOffRow[]> {
  const { rows } = await client.query<WriteOffRow>(
    `SELECT w.id, w.side, w.party_name AS "partyName", w.written_on::text AS date, w.ledger_id AS "ledgerId", w.amount::text AS amount, w.voucher_id AS "voucherId",
            (SELECT json_agg(json_build_object('targetType', i.target_type, 'targetId', i.target_id, 'number', i.target_number, 'amount', i.amount::text) ORDER BY i.target_number, i.target_id)
               FROM small_balance_write_off_items i WHERE i.company_id = w.company_id AND i.write_off_id = w.id) AS items
       FROM small_balance_write_offs w
      WHERE w.company_id = $1 AND ($2::uuid IS NULL OR w.id = $2) AND ($3::uuid IS NULL OR w.client_ref = $3) AND ($4::uuid IS NULL OR w.voucher_id = $4)
        AND ($5::text IS NULL OR w.side = $5)
        AND ($6::uuid[] IS NULL OR EXISTS (SELECT 1 FROM small_balance_write_off_items i WHERE i.company_id = w.company_id AND i.write_off_id = w.id AND i.target_id = ANY($6)))
      ORDER BY w.created_at DESC, w.party_name, w.id LIMIT $7`,
    [companyId, f.id ?? null, f.clientRef ?? null, f.voucherId ?? null, f.side ?? null, f.targetIds ?? null, f.limit ?? null],
  );
  return rows;
}

export async function insert(client: PoolClient, companyId: string, userId: string, clientRef: string, partyId: string, w: WriteOffRow): Promise<void> {
  await client.query(
    `INSERT INTO small_balance_write_offs (id, company_id, client_ref, side, party_id, party_name, written_on, ledger_id, amount, voucher_id, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [w.id, companyId, clientRef, w.side, partyId, w.partyName, w.date, w.ledgerId, w.amount, w.voucherId, userId],
  );
  await client.query(
    `INSERT INTO small_balance_write_off_items (company_id, write_off_id, target_type, target_id, target_number, amount)
     SELECT $1, $2, i."targetType"::banking_alloc_target, i."targetId", i.number, i.amount
       FROM json_to_recordset($3::json) AS i("targetType" text, "targetId" uuid, number text, amount numeric)`,
    [companyId, w.id, JSON.stringify(w.items)],
  );
}
