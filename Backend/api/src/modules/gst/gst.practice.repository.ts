import type { PoolClient } from 'pg';

/**
 * SQL for the practice GST status board (T-1908 D7/D8). Read-only. Scoped to the verified firm and its actively engaged
 * clients on top of the RLS firm branch; the staff rule (assigned clients only) is applied here when the caller has no
 * firm-wide reach.
 */

export interface BoardScope {
  firmId: string;
  userId: string;
  staffOnly: boolean;
}

export interface BoardClient {
  companyId: string;
  name: string;
  gstin: string | null;
  stateCode: string | null;
  frequency: 'monthly' | 'quarterly';
  aatoBand: 'upto_5cr' | 'above_5cr';
  lastActivityAt: string | null;
}

export async function listClients(client: PoolClient, s: BoardScope): Promise<BoardClient[]> {
  const params: unknown[] = [s.firmId];
  let staff = '';
  if (s.staffOnly) {
    params.push(s.userId);
    staff = `AND c.id IN (SELECT st.company_id FROM ca_firm_client_staff st WHERE st.user_id = $2::uuid AND st.ca_firm_id = $1::uuid)`;
  }
  const { rows } = await client.query<{
    id: string; name: string; gstin: string | null; state_code: string | null; return_frequency: 'monthly' | 'quarterly' | null; aato_band: 'upto_5cr' | 'above_5cr' | null; last_activity: Date | null;
  }>(
    `SELECT c.id, c.name, c.gstin, c.state_code, s.return_frequency, s.aato_band,
            (SELECT max(p.updated_at) FROM gst_return_periods p WHERE p.company_id = c.id) AS last_activity
       FROM ca_firm_clients e
       JOIN companies c ON c.id = e.company_id
       LEFT JOIN gst_company_settings s ON s.company_id = c.id
      WHERE e.ca_firm_id = $1::uuid AND e.status = 'active' ${staff}
      ORDER BY lower(c.name), c.id`,
    params,
  );
  return rows.map((r) => ({
    companyId: r.id,
    name: r.name,
    gstin: r.gstin,
    stateCode: r.state_code,
    frequency: r.return_frequency ?? 'monthly',
    aatoBand: r.aato_band ?? 'upto_5cr',
    lastActivityAt: r.last_activity?.toISOString() ?? null,
  }));
}

export interface BoardPeriodRow {
  companyId: string;
  returnType: 'gstr1' | 'gstr3b';
  period: string;
  status: 'open' | 'prepared' | 'filed';
  filedOn: string | null;
}

export async function listPeriods(client: PoolClient, companyIds: string[], periods: string[]): Promise<BoardPeriodRow[]> {
  if (companyIds.length === 0) return [];
  const { rows } = await client.query<{ company_id: string; return_type: 'gstr1' | 'gstr3b'; period: string; status: 'open' | 'prepared' | 'filed'; filed_on: string | null }>(
    `SELECT company_id, return_type, period, status, filed_on::text AS filed_on
       FROM gst_return_periods WHERE company_id = ANY($1::uuid[]) AND period = ANY($2::text[])`,
    [companyIds, periods],
  );
  return rows.map((r) => ({ companyId: r.company_id, returnType: r.return_type, period: r.period, status: r.status, filedOn: r.filed_on }));
}
