import type { AllocationEffect, AllocationTargetType, BankingDocType, BankingInstrument } from '@books/shared';
import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';

/**
 * T-1602 data access for `banking_allocations` reads: plain SQL through the caller's client, every statement
 * filtering `company_id` on top of forced RLS (HANDOFF section 9.8). No business logic. Only the banking module
 * touches these tables (section 3.1). Writing allocations arrives with T-1603.
 */

export interface AllocationSums {
  /** Live allocations of posted documents, effect `settle`. */
  settled: string;
  /** Live allocations of posted documents, effect `refund`. */
  refunded: string;
  /** Live allocations of drafts (and submissions, which are drafts): shown, never subtracted (Q-BNK-14 A). */
  pending: string;
}

export const ZERO_SUMS: AllocationSums = { settled: '0.00', refunded: '0.00', pending: '0.00' };

/**
 * Per target: the live allocation sums. `excludeDocumentId`'s own allocations do not count as pending, so the
 * edit form of a draft shows its own amounts as editable. A `bounced` or `voided` document's allocations are
 * released (`released_at` set) and never counted.
 */
export async function sumLiveAllocations(
  client: PoolClient,
  companyId: string,
  targetType: AllocationTargetType,
  targetIds: string[],
  excludeDocumentId: string | null,
): Promise<Map<string, AllocationSums>> {
  const out = new Map<string, AllocationSums>();
  if (targetIds.length === 0) return out;
  const { rows } = await client.query<{ target_id: string; settled: string; refunded: string; pending: string }>(
    `SELECT a.target_id,
            COALESCE(sum(a.amount) FILTER (WHERE d.status = 'posted' AND a.effect = 'settle'), 0)::text AS settled,
            COALESCE(sum(a.amount) FILTER (WHERE d.status = 'posted' AND a.effect = 'refund'), 0)::text AS refunded,
            COALESCE(sum(a.amount) FILTER (WHERE d.status = 'draft' AND ($4::uuid IS NULL OR d.id <> $4::uuid)), 0)::text AS pending
       FROM banking_allocations a
       JOIN banking_documents d ON d.company_id = a.company_id AND d.id = a.banking_document_id
      WHERE a.company_id = $1 AND a.target_type = $2::banking_alloc_target AND a.target_id = ANY($3::uuid[]) AND a.released_at IS NULL
      GROUP BY a.target_id`,
    [companyId, targetType, targetIds, excludeDocumentId],
  );
  for (const r of rows) out.set(r.target_id, { settled: r.settled, refunded: r.refunded, pending: r.pending });

  // T-4203 D6: live matches of on-account vouchers (`voucher_settlements`) count as settled or refunded too. The
  // voucher is posted by construction (a settled voucher cannot be voided, reversed or edited: T-4202 D4).
  const matches = await client.query<{ target_id: string; settled: string; refunded: string }>(
    `SELECT target_id,
            COALESCE(sum(amount) FILTER (WHERE effect = 'settle'), 0)::text AS settled,
            COALESCE(sum(amount) FILTER (WHERE effect = 'refund'), 0)::text AS refunded
       FROM voucher_settlements
      WHERE company_id = $1 AND target_type = $2::banking_alloc_target AND target_id = ANY($3::uuid[]) AND released_at IS NULL
      GROUP BY target_id`,
    [companyId, targetType, targetIds],
  );
  for (const m of matches.rows) {
    const cur = out.get(m.target_id) ?? ZERO_SUMS;
    out.set(m.target_id, {
      settled: new Decimal(cur.settled).plus(m.settled).toFixed(2),
      refunded: new Decimal(cur.refunded).plus(m.refunded).toFixed(2),
      pending: cur.pending,
    });
  }
  return out;
}

export interface TargetAllocationRow {
  targetId: string;
  documentId: string;
  docType: BankingDocType;
  number: string | null;
  date: string;
  amount: string;
  effect: AllocationEffect;
  state: 'posted' | 'pending' | 'bounced';
  instrument: BankingInstrument;
  chequeNumber: string | null;
}

/** The live allocations (posted and pending) of the given targets with their banking document, for the payments panel. Allocations released by a bounce stay listed with state 'bounced' (never counted in the balance; T-1606). */
export async function listTargetAllocations(
  client: PoolClient,
  companyId: string,
  targetType: AllocationTargetType,
  targetIds: string[],
): Promise<TargetAllocationRow[]> {
  if (targetIds.length === 0) return [];
  const { rows } = await client.query<{
    target_id: string; document_id: string; doc_type: BankingDocType; number: string | null; date: string; amount: string;
    effect: AllocationEffect; status: string; instrument: BankingInstrument; cheque_number: string | null;
  }>(
    `SELECT a.target_id, d.id AS document_id, d.doc_type, d.number, d.date::text AS date, a.amount::text AS amount, a.effect,
            d.status::text AS status, d.instrument, d.cheque_number
       FROM banking_allocations a
       JOIN banking_documents d ON d.company_id = a.company_id AND d.id = a.banking_document_id
      WHERE a.company_id = $1 AND a.target_type = $2::banking_alloc_target AND a.target_id = ANY($3::uuid[])
        AND ((a.released_at IS NULL AND d.status IN ('posted', 'draft'))
             OR (a.release_reason = 'bounced' AND d.status = 'bounced'))
      ORDER BY d.date, d.number NULLS LAST, a.line_no`,
    [companyId, targetType, targetIds],
  );
  return rows.map((r) => ({
    targetId: r.target_id,
    documentId: r.document_id,
    docType: r.doc_type,
    number: r.number,
    date: r.date,
    amount: r.amount,
    effect: r.effect,
    state: r.status === 'posted' ? 'posted' : r.status === 'bounced' ? 'bounced' : 'pending',
    instrument: r.instrument,
    chequeNumber: r.cheque_number,
  }));
}

/** D6: live allocations of posted banking documents against one target: how many, and the first document's number. */
export async function countPostedAllocations(
  client: PoolClient,
  companyId: string,
  targetType: AllocationTargetType,
  targetId: string,
): Promise<{ count: number; firstNumber: string | null }> {
  const { rows } = await client.query<{ n: string; first_number: string | null }>(
    `SELECT count(*)::text AS n, (array_agg(d.number ORDER BY d.date, d.number))[1] AS first_number
       FROM banking_allocations a
       JOIN banking_documents d ON d.company_id = a.company_id AND d.id = a.banking_document_id
      WHERE a.company_id = $1 AND a.target_type = $2::banking_alloc_target AND a.target_id = $3
        AND a.released_at IS NULL AND d.status = 'posted'`,
    [companyId, targetType, targetId],
  );
  return { count: Number(rows[0]?.n ?? '0'), firstNumber: rows[0]?.first_number ?? null };
}

/** D5: a transaction-scoped advisory lock on one key (released at commit or rollback). */
export async function advisoryXactLock(client: PoolClient, key: string): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [key]);
}

/** Today in the company's calendar (Asia/Kolkata, as the other modules). */
export async function today(client: PoolClient): Promise<string> {
  const { rows } = await client.query<{ d: string }>(`SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date)::text AS d`);
  return rows[0]!.d;
}

/** T-4202: the live matches (`voucher_settlements`) of one voucher: target type and id only; numbers come from the owners. */
export async function listLiveVoucherSettlementTargets(
  client: PoolClient,
  companyId: string,
  voucherId: string,
): Promise<Array<{ targetType: AllocationTargetType; targetId: string }>> {
  const { rows } = await client.query<{ target_type: AllocationTargetType; target_id: string }>(
    `SELECT target_type::text AS target_type, target_id FROM voucher_settlements
      WHERE company_id = $1 AND voucher_id = $2 AND released_at IS NULL`,
    [companyId, voucherId],
  );
  return rows.map((r) => ({ targetType: r.target_type, targetId: r.target_id }));
}

/**
 * T-1710 D1: the settled and refunded sums of targets AS AT a date. A document counts when it is dated on or before
 * `asOf` and is either live-posted now, or was bounced after `asOf` (its money was in the books on that date). Live
 * `voucher_settlements` matches (T-4203 D6) count by their voucher's date, as they do in `sumLiveAllocations`.
 * Without `targetIds` every target of the type is covered. Drafts never count (Q-BNK-14 A).
 */
export async function sumAllocationsAsOf(
  client: PoolClient,
  companyId: string,
  targetType: AllocationTargetType,
  asOf: string,
  targetIds: string[] | null,
): Promise<Map<string, { settled: string; refunded: string }>> {
  const { rows } = await client.query<{ target_id: string; settled: string; refunded: string }>(
    `SELECT target_id, COALESCE(sum(amount) FILTER (WHERE effect = 'settle'), 0)::text AS settled,
            COALESCE(sum(amount) FILTER (WHERE effect = 'refund'), 0)::text AS refunded
       FROM (
         SELECT a.target_id, a.amount, a.effect
           FROM banking_allocations a
           JOIN banking_documents d ON d.company_id = a.company_id AND d.id = a.banking_document_id
          WHERE a.company_id = $1 AND a.target_type = $2::banking_alloc_target AND ($4::uuid[] IS NULL OR a.target_id = ANY($4::uuid[]))
            AND d.date <= $3::date
            AND ((a.released_at IS NULL AND d.status = 'posted')
                 OR (a.release_reason = 'bounced' AND d.status = 'bounced' AND d.bounced_on > $3::date))
         UNION ALL
         SELECT s.target_id, s.amount, s.effect
           FROM voucher_settlements s
           JOIN vouchers v ON v.company_id = s.company_id AND v.id = s.voucher_id
          WHERE s.company_id = $1 AND s.target_type = $2::banking_alloc_target AND ($4::uuid[] IS NULL OR s.target_id = ANY($4::uuid[]))
            AND s.released_at IS NULL AND v.voucher_date <= $3::date
       ) x
      GROUP BY target_id`,
    [companyId, targetType, asOf, targetIds],
  );
  return new Map(rows.map((r) => [r.target_id, { settled: r.settled, refunded: r.refunded }]));
}

export interface AllocationEvent {
  targetId: string;
  date: string;
  /** Signed: what it takes off the bill. A bounced cheque comes back, below zero, on the day it bounced. */
  amount: string;
}

/** T-6703: every change to what is unpaid on these documents, day by day, up to `asOf`. The same rows `sumAllocationsAsOf` adds up. */
export async function listAllocationEvents(client: PoolClient, companyId: string, targetType: AllocationTargetType, asOf: string): Promise<AllocationEvent[]> {
  const { rows } = await client.query<{ target_id: string; d: string; amount: string }>(
    `WITH money AS (
       SELECT a.target_id, d.date AS d, CASE a.effect WHEN 'settle' THEN a.amount ELSE -a.amount END AS amount,
              CASE WHEN d.status = 'bounced' THEN d.bounced_on END AS back_on
         FROM banking_allocations a
         JOIN banking_documents d ON d.company_id = a.company_id AND d.id = a.banking_document_id
        WHERE a.company_id = $1 AND a.target_type = $2::banking_alloc_target AND d.date <= $3::date
          AND ((a.released_at IS NULL AND d.status = 'posted') OR (a.release_reason = 'bounced' AND d.status = 'bounced'))
       UNION ALL
       SELECT s.target_id, v.voucher_date, CASE s.effect WHEN 'settle' THEN s.amount ELSE -s.amount END, NULL::date
         FROM voucher_settlements s
         JOIN vouchers v ON v.company_id = s.company_id AND v.id = s.voucher_id
        WHERE s.company_id = $1 AND s.target_type = $2::banking_alloc_target AND s.released_at IS NULL AND v.voucher_date <= $3::date
     )
     SELECT target_id, d::text AS d, amount::text AS amount FROM money
     UNION ALL
     SELECT target_id, back_on::text, (-amount)::text FROM money WHERE back_on <= $3::date`,
    [companyId, targetType, asOf],
  );
  return rows.map((r) => ({ targetId: r.target_id, date: r.d, amount: r.amount }));
}

/** T-1710 D1: whether the company has ever reallocated a posted document's allocations (as-at figures then use the current targets). */
export async function hasReallocations(client: PoolClient, companyId: string): Promise<boolean> {
  const { rows } = await client.query<{ x: number }>(
    `SELECT 1 AS x FROM banking_allocations WHERE company_id = $1 AND release_reason = 'reallocated' LIMIT 1`,
    [companyId],
  );
  return rows.length > 0;
}
