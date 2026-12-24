import type { PoolClient } from 'pg';

/**
 * SQL for the return period tables (T-1908). Every statement carries an explicit `company_id` (HANDOFF section 9.8) on top
 * of forced RLS. No business logic. The snapshot is only read when asked for (it can be large).
 */

export interface PeriodRow {
  id: string;
  returnType: 'gstr1' | 'gstr3b';
  period: string;
  status: 'open' | 'prepared' | 'filed';
  hasSnapshot: boolean;
  preparedAt: string | null;
  preparedBy: { id: string; name: string } | null;
  filedAt: string | null;
  filedBy: { id: string; name: string } | null;
  filedOn: string | null;
  arn: string | null;
  note: string | null;
  setoffVoucherId: string | null;
  paymentVoucherId: string | null;
  version: number;
  updatedAt: string;
}

interface Db {
  id: string;
  return_type: PeriodRow['returnType'];
  period: string;
  status: PeriodRow['status'];
  has_snapshot: boolean;
  prepared_at: Date | null;
  prepared_by: string | null;
  prepared_by_name: string | null;
  filed_at: Date | null;
  filed_by: string | null;
  filed_by_name: string | null;
  filed_on: string | null;
  arn: string | null;
  note: string | null;
  setoff_voucher_id: string | null;
  payment_voucher_id: string | null;
  version: number;
  updated_at: Date;
}

const SELECT = `SELECT p.id, p.return_type, p.period, p.status, (p.snapshot IS NOT NULL) AS has_snapshot,
       p.prepared_at, p.prepared_by, pu.full_name AS prepared_by_name,
       p.filed_at, p.filed_by, fu.full_name AS filed_by_name, p.filed_on::text AS filed_on,
       p.arn, p.note, p.setoff_voucher_id, p.payment_voucher_id, p.version, p.updated_at
  FROM gst_return_periods p
  LEFT JOIN users pu ON pu.id = p.prepared_by
  LEFT JOIN users fu ON fu.id = p.filed_by`;

const toRow = (r: Db): PeriodRow => ({
  id: r.id,
  returnType: r.return_type,
  period: r.period,
  status: r.status,
  hasSnapshot: r.has_snapshot,
  preparedAt: r.prepared_at?.toISOString() ?? null,
  preparedBy: r.prepared_by && r.prepared_by_name ? { id: r.prepared_by, name: r.prepared_by_name } : null,
  filedAt: r.filed_at?.toISOString() ?? null,
  filedBy: r.filed_by && r.filed_by_name ? { id: r.filed_by, name: r.filed_by_name } : null,
  filedOn: r.filed_on,
  arn: r.arn,
  note: r.note,
  setoffVoucherId: r.setoff_voucher_id,
  paymentVoucherId: r.payment_voucher_id,
  version: r.version,
  updatedAt: r.updated_at.toISOString(),
});

export async function find(client: PoolClient, companyId: string, returnType: string, period: string, forUpdate = false): Promise<PeriodRow | null> {
  const { rows } = await client.query<Db>(
    `${SELECT} WHERE p.company_id = $1 AND p.return_type = $2 AND p.period = $3${forUpdate ? ' FOR UPDATE OF p' : ''}`,
    [companyId, returnType, period],
  );
  return rows[0] ? toRow(rows[0]) : null;
}

export async function listForPeriods(client: PoolClient, companyId: string, periods: string[]): Promise<PeriodRow[]> {
  const { rows } = await client.query<Db>(`${SELECT} WHERE p.company_id = $1 AND p.period = ANY($2::text[])`, [companyId, periods]);
  return rows.map(toRow);
}

export async function readSnapshot(client: PoolClient, companyId: string, id: string): Promise<unknown> {
  const { rows } = await client.query<{ snapshot: unknown }>('SELECT snapshot FROM gst_return_periods WHERE company_id = $1 AND id = $2', [companyId, id]);
  return rows[0]?.snapshot ?? null;
}

export interface PeriodWrite {
  status: PeriodRow['status'];
  snapshot: unknown | null;
  snapshotHash: string | null;
  preparedAt: Date | null;
  preparedBy: string | null;
  filedAt: Date | null;
  filedBy: string | null;
  filedOn: string | null;
  arn: string | null;
  note: string | null;
}

/** Returns the new row id, or null when a concurrent first transition already created the row (unique conflict). */
export async function insert(client: PoolClient, companyId: string, returnType: string, period: string, w: PeriodWrite): Promise<string | null> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO gst_return_periods (company_id, return_type, period, status, snapshot, snapshot_hash, prepared_at, prepared_by, filed_at, filed_by, filed_on, arn, note)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11::date, $12, $13)
     ON CONFLICT (company_id, return_type, period) DO NOTHING
     RETURNING id`,
    [companyId, returnType, period, w.status, w.snapshot === null ? null : JSON.stringify(w.snapshot), w.snapshotHash, w.preparedAt, w.preparedBy, w.filedAt, w.filedBy, w.filedOn, w.arn, w.note],
  );
  return rows[0]?.id ?? null;
}

export async function update(client: PoolClient, companyId: string, id: string, w: PeriodWrite): Promise<void> {
  await client.query(
    `UPDATE gst_return_periods
        SET status = $3, snapshot = $4::jsonb, snapshot_hash = $5, prepared_at = $6, prepared_by = $7, filed_at = $8, filed_by = $9,
            filed_on = $10::date, arn = $11, note = $12, version = version + 1, updated_at = now()
      WHERE company_id = $1 AND id = $2`,
    [companyId, id, w.status, w.snapshot === null ? null : JSON.stringify(w.snapshot), w.snapshotHash, w.preparedAt, w.preparedBy, w.filedAt, w.filedBy, w.filedOn, w.arn, w.note],
  );
}

/** Keep the stored snapshot untouched (reopen keeps the filed snapshot as the baseline for drift). */
export async function updateKeepSnapshot(client: PoolClient, companyId: string, id: string, w: Omit<PeriodWrite, 'snapshot' | 'snapshotHash'>): Promise<void> {
  await client.query(
    `UPDATE gst_return_periods
        SET status = $3, prepared_at = $4, prepared_by = $5, filed_at = $6, filed_by = $7, filed_on = $8::date, arn = $9, note = $10,
            version = version + 1, updated_at = now()
      WHERE company_id = $1 AND id = $2`,
    [companyId, id, w.status, w.preparedAt, w.preparedBy, w.filedAt, w.filedBy, w.filedOn, w.arn, w.note],
  );
}

export async function insertEvent(
  client: PoolClient,
  companyId: string,
  periodId: string,
  e: { action: 'prepared' | 'unprepared' | 'filed' | 'reopened'; snapshotHash: string | null; snapshot: unknown | null; reason: string | null; actorId: string },
): Promise<void> {
  await client.query(
    `INSERT INTO gst_return_period_events (company_id, period_id, action, snapshot_hash, snapshot, reason, actor_id) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)`,
    [companyId, periodId, e.action, e.snapshotHash, e.snapshot === null ? null : JSON.stringify(e.snapshot), e.reason, e.actorId],
  );
}

/** T-1909: remember the draft (or posted) set-off / payment voucher of a period. Bumps the version like every other write. */
export async function setVoucherRef(client: PoolClient, companyId: string, id: string, kind: 'setoff' | 'payment', voucherId: string): Promise<void> {
  const column = kind === 'setoff' ? 'setoff_voucher_id' : 'payment_voucher_id';
  await client.query(`UPDATE gst_return_periods SET ${column} = $3, version = version + 1, updated_at = now() WHERE company_id = $1 AND id = $2`, [companyId, id, voucherId]);
}

/** Every set-off and payment entry made from a GSTR-3B of this company. */
export async function listVoucherIds(client: PoolClient, companyId: string): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT v.id FROM gst_return_periods p CROSS JOIN LATERAL unnest(ARRAY[p.setoff_voucher_id, p.payment_voucher_id]) AS v(id) WHERE p.company_id = $1 AND v.id IS NOT NULL`,
    [companyId],
  );
  return rows.map((r) => r.id);
}
