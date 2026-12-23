import type { AppropriationLine, CompanyEntityType, YearEndCheckCode } from '@books/shared';
import type { PoolClient } from 'pg';

/**
 * SQL for the year-end closing (T-2001, T-2002). Every statement carries an explicit `company_id` on top of forced RLS
 * (HANDOFF §9.8); NUMERIC and dates leave the database as text (HANDOFF §9.7).
 */

export interface AcknowledgedWarning {
  code: YearEndCheckCode;
  count: number;
  amount: string | null;
}

export interface StoredAppropriationLine extends AppropriationLine {
  ledgerId: string;
  amount: string;
}

/** What was closed: every ledger with a balance at the year end, signed, debit positive. */
export interface ClosingSnapshot {
  version: 1;
  asOf: string;
  netProfit: string;
  closingStock: string;
  ledgers: { ledgerId: string; name: string; groupId: string; nature: 'asset' | 'liability' | 'income' | 'expense'; closing: string }[];
  totals: { debit: string; credit: string };
}

export interface ClosingRow {
  id: string;
  financialYearId: string;
  status: 'closed' | 'reopened';
  entityType: CompanyEntityType;
  netProfit: string;
  closingStock: string;
  transferVoucherId: string | null;
  transferVoucherNumber: string | null;
  appropriation: StoredAppropriationLine[];
  acknowledgedWarnings: AcknowledgedWarning[];
  lockBeforeClose: string | null;
  lockAfterClose: string;
  note: string | null;
  closedAt: string;
  closedByName: string;
  reopenedAt: string | null;
  reopenedByName: string | null;
  reopenReason: string | null;
}

const CLOSING_SELECT = `
  SELECT c.id, c.financial_year_id, c.status, c.entity_type, c.net_profit::text AS net_profit, c.closing_stock::text AS closing_stock,
         c.transfer_voucher_id, v.number AS transfer_voucher_number, c.appropriation, c.acknowledged_warnings,
         c.lock_before_close::text AS lock_before_close, c.lock_after_close::text AS lock_after_close, c.note,
         c.closed_at, cu.full_name AS closed_by_name, c.reopened_at, ru.full_name AS reopened_by_name, c.reopen_reason
    FROM financial_year_closings c
    LEFT JOIN vouchers v ON v.company_id = c.company_id AND v.id = c.transfer_voucher_id
    LEFT JOIN users cu ON cu.id = c.closed_by
    LEFT JOIN users ru ON ru.id = c.reopened_by`;

interface ClosingDbRow {
  id: string; financial_year_id: string; status: 'closed' | 'reopened'; entity_type: CompanyEntityType; net_profit: string; closing_stock: string;
  transfer_voucher_id: string | null; transfer_voucher_number: string | null; appropriation: StoredAppropriationLine[];
  acknowledged_warnings: AcknowledgedWarning[]; lock_before_close: string | null; lock_after_close: string; note: string | null;
  closed_at: Date; closed_by_name: string | null; reopened_at: Date | null; reopened_by_name: string | null; reopen_reason: string | null;
}

function mapClosing(r: ClosingDbRow): ClosingRow {
  return {
    id: r.id, financialYearId: r.financial_year_id, status: r.status, entityType: r.entity_type, netProfit: r.net_profit, closingStock: r.closing_stock,
    transferVoucherId: r.transfer_voucher_id, transferVoucherNumber: r.transfer_voucher_number, appropriation: r.appropriation,
    acknowledgedWarnings: r.acknowledged_warnings, lockBeforeClose: r.lock_before_close, lockAfterClose: r.lock_after_close, note: r.note,
    closedAt: r.closed_at.toISOString(), closedByName: r.closed_by_name ?? '', reopenedAt: r.reopened_at?.toISOString() ?? null,
    reopenedByName: r.reopened_by_name, reopenReason: r.reopen_reason,
  };
}

/** Every close of one year, newest first. */
export async function listClosings(client: PoolClient, companyId: string, financialYearId: string): Promise<ClosingRow[]> {
  const { rows } = await client.query<ClosingDbRow>(
    `${CLOSING_SELECT} WHERE c.company_id = $1 AND c.financial_year_id = $2 ORDER BY c.closed_at DESC, c.id`,
    [companyId, financialYearId],
  );
  return rows.map(mapClosing);
}

/** The most recent close of any year of the company (live or reopened): the source of the suggested targets (Q-YE-06 A, Q-YE-07 A). */
export async function findLastClosing(client: PoolClient, companyId: string): Promise<ClosingRow | null> {
  const { rows } = await client.query<ClosingDbRow>(`${CLOSING_SELECT} WHERE c.company_id = $1 ORDER BY c.closed_at DESC, c.id LIMIT 1`, [companyId]);
  return rows[0] ? mapClosing(rows[0]) : null;
}

export async function findSnapshot(client: PoolClient, companyId: string, closingId: string): Promise<ClosingSnapshot | null> {
  const { rows } = await client.query<{ snapshot: ClosingSnapshot }>(
    `SELECT snapshot FROM financial_year_closings WHERE company_id = $1 AND id = $2`,
    [companyId, closingId],
  );
  return rows[0]?.snapshot ?? null;
}

/** T-2002 D7: the frozen closing stock of every closed year, by the year's end date. */
export async function listFrozenStock(client: PoolClient, companyId: string): Promise<{ endDate: string; value: string; costMissingCount: number }[]> {
  const { rows } = await client.query<{ end_date: string; value: string; missing: number | null }>(
    `SELECT f.end_date::text AS end_date, c.closing_stock::text AS value,
            (SELECT (w->>'count')::int FROM jsonb_array_elements(c.acknowledged_warnings) w WHERE w->>'code' = 'stock_cost_missing' LIMIT 1) AS missing
       FROM financial_year_closings c
       JOIN financial_years f ON f.company_id = c.company_id AND f.id = c.financial_year_id
      WHERE c.company_id = $1 AND c.status = 'closed'`,
    [companyId],
  );
  return rows.map((r) => ({ endDate: r.end_date, value: r.value, costMissingCount: r.missing ?? 0 }));
}

/** The latest closed year that ends after `date` (or on it), if any. */
export async function findClosedYearEndingFrom(client: PoolClient, companyId: string, date: string): Promise<{ label: string; endDate: string } | null> {
  const { rows } = await client.query<{ label: string; end_date: string }>(
    `SELECT label, end_date::text AS end_date FROM financial_years
      WHERE company_id = $1 AND status = 'closed' AND end_date >= $2::date ORDER BY end_date DESC LIMIT 1`,
    [companyId, date],
  );
  return rows[0] ? { label: rows[0].label, endDate: rows[0].end_date } : null;
}

/** `companies.entity_type`: a single-column read (accounting never imports tenancy). */
export async function getEntityType(client: PoolClient, companyId: string): Promise<CompanyEntityType | null> {
  const { rows } = await client.query<{ entity_type: CompanyEntityType | null }>(`SELECT entity_type FROM companies WHERE id = $1`, [companyId]);
  return rows[0]?.entity_type ?? null;
}

/** Drafts entered by hand and dated in the range. */
export async function listManualDraftIds(client: PoolClient, companyId: string, from: string, to: string): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT id FROM vouchers WHERE company_id = $1 AND status = 'draft' AND source_type IS NULL AND voucher_date BETWEEN $2::date AND $3::date`,
    [companyId, from, to],
  );
  return rows.map((r) => r.id);
}

/** Posted vouchers of the year, the closing journal itself excluded. */
export async function hasPostedInRange(client: PoolClient, companyId: string, from: string, to: string): Promise<boolean> {
  const { rows } = await client.query<{ x: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM vouchers WHERE company_id = $1 AND status = 'posted' AND voucher_date BETWEEN $2::date AND $3::date
        AND source_type IS DISTINCT FROM 'year_end_close') AS x`,
    [companyId, from, to],
  );
  return rows[0]?.x === true;
}

/** Net (debit - credit) put on a ledger in the range by anything other than a year-end close. */
export async function otherMovementOn(client: PoolClient, companyId: string, ledgerId: string, from: string, to: string): Promise<{ net: string; count: number }> {
  const { rows } = await client.query<{ net: string; n: number }>(
    `SELECT COALESCE(sum(l.debit - l.credit), 0)::text AS net, count(DISTINCT v.id)::int AS n
       FROM posted_voucher_lines l JOIN vouchers v ON v.company_id = l.company_id AND v.id = l.voucher_id
      WHERE l.company_id = $1 AND l.ledger_id = $2 AND l.voucher_date BETWEEN $3::date AND $4::date AND v.source_type IS DISTINCT FROM 'year_end_close'`,
    [companyId, ledgerId, from, to],
  );
  return { net: rows[0]?.net ?? '0', count: rows[0]?.n ?? 0 };
}

/** The year row, locked for the whole close or reopen: document writes read it FOR KEY SHARE and so wait. */
export async function lockFinancialYear(client: PoolClient, companyId: string, id: string): Promise<'open' | 'closed' | null> {
  const { rows } = await client.query<{ status: 'open' | 'closed' }>(
    `SELECT status FROM financial_years WHERE company_id = $1 AND id = $2 FOR UPDATE`,
    [companyId, id],
  );
  return rows[0]?.status ?? null;
}

export async function setFinancialYearStatus(client: PoolClient, companyId: string, id: string, status: 'open' | 'closed'): Promise<void> {
  await client.query(`UPDATE financial_years SET status = $3::fy_status WHERE company_id = $1 AND id = $2`, [companyId, id, status]);
}

export interface InsertClosingInput {
  id: string;
  companyId: string;
  financialYearId: string;
  entityType: CompanyEntityType;
  netProfit: string;
  closingStock: string;
  transferVoucherId: string | null;
  appropriation: StoredAppropriationLine[];
  acknowledgedWarnings: AcknowledgedWarning[];
  snapshot: ClosingSnapshot;
  snapshotHash: string;
  lockBeforeClose: string | null;
  lockAfterClose: string;
  note: string | null;
  closedBy: string;
}

export async function insertClosing(client: PoolClient, i: InsertClosingInput): Promise<void> {
  await client.query(
    `INSERT INTO financial_year_closings (id, company_id, financial_year_id, status, entity_type, net_profit, closing_stock, transfer_voucher_id,
        appropriation, acknowledged_warnings, snapshot, snapshot_hash, lock_before_close, lock_after_close, note, closed_by)
     VALUES ($1,$2,$3,'closed',$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10::jsonb,$11,$12,$13,$14,$15)`,
    [
      i.id, i.companyId, i.financialYearId, i.entityType, i.netProfit, i.closingStock, i.transferVoucherId, JSON.stringify(i.appropriation),
      JSON.stringify(i.acknowledgedWarnings), JSON.stringify(i.snapshot), i.snapshotHash, i.lockBeforeClose, i.lockAfterClose, i.note, i.closedBy,
    ],
  );
}

export async function markClosingReopened(client: PoolClient, companyId: string, id: string, userId: string, reason: string): Promise<void> {
  await client.query(
    `UPDATE financial_year_closings SET status = 'reopened', reopened_by = $3, reopened_at = now(), reopen_reason = $4
      WHERE company_id = $1 AND id = $2`,
    [companyId, id, userId, reason],
  );
}
