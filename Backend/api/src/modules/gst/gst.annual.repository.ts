import type { GstAnnualReturnView } from '@books/shared';
import type { PoolClient } from 'pg';

/** T-5803 - SQL of the yearly GST return tracker. */

interface AnnualDbRow {
  company_id: string;
  need: GstAnnualReturnView['need'];
  status: GstAnnualReturnView['status'];
  filed_on: string | null;
  arn: string | null;
  reconciliation_filed: boolean;
  note: string | null;
  version: number;
}
const COLUMNS = 'company_id, need, status, filed_on::text AS filed_on, arn, reconciliation_filed, note, version';
const toView = (r: AnnualDbRow): GstAnnualReturnView => ({
  need: r.need,
  status: r.status,
  filedOn: r.filed_on,
  arn: r.arn,
  reconciliationFiled: r.reconciliation_filed,
  note: r.note,
  version: r.version,
});

export async function find(client: PoolClient, companyId: string, fy: number): Promise<GstAnnualReturnView | null> {
  const { rows } = await client.query<AnnualDbRow>(`SELECT ${COLUMNS} FROM gst_annual_returns WHERE company_id = $1 AND fy_start = $2 FOR UPDATE`, [companyId, fy]);
  return rows[0] ? toView(rows[0]) : null;
}

export async function listFor(client: PoolClient, companyIds: string[], fy: number): Promise<Map<string, GstAnnualReturnView>> {
  const { rows } = await client.query<AnnualDbRow>(`SELECT ${COLUMNS} FROM gst_annual_returns WHERE company_id = ANY($1::uuid[]) AND fy_start = $2`, [companyIds, fy]);
  return new Map(rows.map((r) => [r.company_id, toView(r)]));
}

/** Null when someone else saved the first record in the meantime. */
export async function save(client: PoolClient, companyId: string, fy: number, v: Omit<GstAnnualReturnView, 'version'>, expectedVersion: number, userId: string): Promise<GstAnnualReturnView | null> {
  const values = [companyId, fy, v.need, v.status, v.filedOn, v.arn, v.reconciliationFiled, v.note, userId];
  const { rows } =
    expectedVersion === 0
      ? await client.query<AnnualDbRow>(
          `INSERT INTO gst_annual_returns (company_id, fy_start, need, status, filed_on, arn, reconciliation_filed, note, updated_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (company_id, fy_start) DO NOTHING RETURNING ${COLUMNS}`,
          values,
        )
      : await client.query<AnnualDbRow>(
          `UPDATE gst_annual_returns
              SET need = $3, status = $4, filed_on = $5, arn = $6, reconciliation_filed = $7, note = $8, updated_by = $9, version = version + 1, updated_at = now()
            WHERE company_id = $1 AND fy_start = $2 AND version = $10 RETURNING ${COLUMNS}`,
          [...values, expectedVersion],
        );
  return rows[0] ? toView(rows[0]) : null;
}
