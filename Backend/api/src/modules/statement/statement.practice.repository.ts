import type { PracticeStatementFilter } from '@books/shared';
import type { PoolClient } from 'pg';

/**
 * T-2621 / T-2622 - SQL for the firm's view of its clients' bank statements. Read-only, on top of the firm RLS branches
 * (0070). It names no balance, no file key and only the last four digits of an account number.
 */

export interface FirmScope {
  firmId: string;
  userId: string;
  /** Without firm-wide reach: only the clients the person is assigned to (T-1101 staff rule). */
  staffOnly: boolean;
}

/** Clients the caller can reach. Uses `$1` = firm, `$2` = the user, or null for someone with firm-wide reach. */
const REACH = `SELECT e.company_id FROM ca_firm_clients e
   WHERE e.ca_firm_id = $1::uuid AND e.status = 'active'
     AND ($2::uuid IS NULL OR EXISTS (
           SELECT 1 FROM ca_firm_client_staff st WHERE st.user_id = $2::uuid AND st.ca_firm_id = $1::uuid AND st.company_id = e.company_id))`;
const reachOf = (s: FirmScope): [string, string | null] => [s.firmId, s.staffOnly ? s.userId : null];

export interface StatementStateRow {
  companyId: string;
  accounts: number;
  accountsWithout: number;
  coveredTo: string | null;
  reading: number;
  attention: number;
  lastUploadAt: string | null;
}

/** One row per client that has a bank account or an upload. `coveredTo` is the account that lags behind, not the newest one. */
export async function stateByClient(client: PoolClient, s: FirmScope): Promise<StatementStateRow[]> {
  const { rows } = await client.query<{
    company_id: string; accounts: number; accounts_without: number; covered_to: string | null; reading: number; attention: number; last_upload: Date | null;
  }>(
    `WITH reach AS (${REACH}),
     up AS (
       SELECT u.company_id, u.bank_account_id,
              count(*) FILTER (WHERE u.status IN ('queued', 'processing'))::int AS reading,
              count(*) FILTER (WHERE u.status IN ('needs_mapping', 'failed'))::int AS attention,
              bool_or(u.status = 'parsed') AS any_read,
              max(u.period_to) FILTER (WHERE u.status = 'parsed') AS covered_to,
              max(u.created_at) AS last_upload
         FROM statement_uploads u
        WHERE u.status <> 'discarded' AND u.company_id IN (SELECT company_id FROM reach)
        GROUP BY u.company_id, u.bank_account_id
     )
     SELECT b.company_id,
            count(*) FILTER (WHERE b.status = 'active')::int AS accounts,
            count(*) FILTER (WHERE b.status = 'active' AND up.any_read IS NOT TRUE)::int AS accounts_without,
            (min(up.covered_to) FILTER (WHERE b.status = 'active'))::text AS covered_to,
            COALESCE(sum(up.reading), 0)::int AS reading,
            COALESCE(sum(up.attention), 0)::int AS attention,
            max(up.last_upload) AS last_upload
       FROM bank_accounts b
       LEFT JOIN up ON up.bank_account_id = b.id AND up.company_id = b.company_id
      WHERE b.company_id IN (SELECT company_id FROM reach)
      GROUP BY b.company_id`,
    reachOf(s),
  );
  return rows.map((r) => ({
    companyId: r.company_id,
    accounts: r.accounts,
    accountsWithout: r.accounts_without,
    coveredTo: r.covered_to,
    reading: r.reading,
    attention: r.attention,
    lastUploadAt: r.last_upload?.toISOString() ?? null,
  }));
}

export interface ClientAccounts {
  id: string;
  name: string;
  accounts: { id: string; name: string; last4: string }[];
}

/** Every reachable client in name order with its active bank accounts; a client without one is listed too. */
export async function accountsByClient(client: PoolClient, s: FirmScope): Promise<ClientAccounts[]> {
  const { rows } = await client.query<ClientAccounts>(
    `SELECT c.id, c.name,
            COALESCE(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'last4', right(b.account_number, 4)) ORDER BY lower(b.name), b.id)
                     FILTER (WHERE b.id IS NOT NULL), '[]'::jsonb) AS accounts
       FROM companies c
       LEFT JOIN bank_accounts b ON b.company_id = c.id AND b.status = 'active'
      WHERE c.id IN (${REACH})
      GROUP BY c.id, c.name
      ORDER BY lower(c.name), c.id`,
    reachOf(s),
  );
  return rows;
}

export interface FirmUploadRow {
  id: string;
  company_id: string;
  company_name: string;
  bank_account_name: string;
  filename: string;
  status: 'queued' | 'processing' | 'needs_mapping' | 'parsed' | 'failed' | 'discarded';
  failure_code: string | null;
  account_mismatch: boolean;
  period_from: string | null;
  period_to: string | null;
  row_count: number;
  uploaded_by_name: string;
  created_at: Date;
}

const SHOW: Record<PracticeStatementFilter, string> = {
  reading: `u.status IN ('queued', 'processing')`,
  attention: `u.status IN ('needs_mapping', 'failed')`,
  read: `u.status = 'parsed'`,
};

export async function listUploads(
  client: PoolClient,
  s: FirmScope,
  q: { show?: PracticeStatementFilter; page: number; pageSize: number },
): Promise<{ rows: FirmUploadRow[]; total: number }> {
  const where = `u.company_id IN (${REACH}) AND ${q.show ? SHOW[q.show] : `u.status <> 'discarded'`}`;
  const total = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM statement_uploads u WHERE ${where}`, reachOf(s));
  const { rows } = await client.query<FirmUploadRow>(
    `SELECT u.id, u.company_id, c.name AS company_name, b.name AS bank_account_name, u.original_filename AS filename, u.status, u.failure_code,
            u.warnings @> '[{"code": "ACCOUNT_NUMBER_MISMATCH"}]'::jsonb AS account_mismatch,
            u.period_from::text AS period_from, u.period_to::text AS period_to, u.row_count, p.full_name AS uploaded_by_name, u.created_at
       FROM statement_uploads u
       JOIN companies c ON c.id = u.company_id
       JOIN bank_accounts b ON b.id = u.bank_account_id
       JOIN users p ON p.id = u.uploaded_by
      WHERE ${where}
      ORDER BY u.created_at DESC, u.id
      LIMIT $3 OFFSET $4`,
    [...reachOf(s), q.pageSize, (q.page - 1) * q.pageSize],
  );
  return { rows, total: total.rows[0]!.n };
}
