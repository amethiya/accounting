import { SUPPORT_ACCESS_HOURS, SUPPORT_REQUEST_DAYS } from '@books/shared';
import type { SupportAccessState } from '@books/shared';
import type { PoolClient } from 'pg';

/** Data access for `support_accesses` (M46), which this module owns. No business rules; the caller's RLS session applies. */

export type SupportAccessDbStatus = 'requested' | 'approved' | 'declined' | 'withdrawn' | 'ended';

export interface SupportAccessRow {
  id: string;
  companyId: string;
  requestedBy: string;
  reason: string;
  state: SupportAccessState;
  requestedAt: Date;
  decidedBy: string | null;
  decidedAt: Date | null;
  expiresAt: Date | null;
  endedBy: string | null;
  endedAt: Date | null;
}

const STALE = `requested_at <= now() - interval '${SUPPORT_REQUEST_DAYS} days'`;
/** The database clock decides what has run out, so every reader agrees. */
const STATE = `CASE
    WHEN status = 'approved' THEN CASE WHEN expires_at > now() THEN 'active' ELSE 'expired' END
    WHEN status = 'requested' AND ${STALE} THEN 'unanswered'
    ELSE status::text END`;
const COLUMNS = `id, company_id AS "companyId", requested_by AS "requestedBy", reason, ${STATE} AS state, requested_at AS "requestedAt",
  decided_by AS "decidedBy", decided_at AS "decidedAt", expires_at AS "expiresAt", ended_by AS "endedBy", ended_at AS "endedAt"`;
const OPEN = `((status = 'approved' AND expires_at > now()) OR (status = 'requested' AND NOT (${STALE})))`;

export async function findOpenWindow(client: PoolClient, userId: string, companyId: string): Promise<{ id: string; expiresAt: Date } | null> {
  const { rows } = await client.query<{ id: string; expiresAt: Date }>(
    `SELECT id, expires_at AS "expiresAt" FROM support_accesses
      WHERE requested_by = $1 AND company_id = $2 AND status = 'approved' AND expires_at > now()
      ORDER BY expires_at DESC LIMIT 1`,
    [userId, companyId],
  );
  return rows[0] ?? null;
}

export async function list(
  client: PoolClient,
  input: { companyId: string | null; openOnly: boolean; page: number; pageSize: number },
): Promise<{ rows: SupportAccessRow[]; total: number }> {
  const where = `($1::uuid IS NULL OR company_id = $1) AND ($2::boolean = false OR ${OPEN})`;
  const params = [input.companyId, input.openOnly];
  const { rows: counted } = await client.query<{ total: string }>(`SELECT count(*) AS total FROM support_accesses WHERE ${where}`, params);
  // What needs someone's attention first, then the newest.
  const { rows } = await client.query<SupportAccessRow>(
    `SELECT ${COLUMNS} FROM support_accesses WHERE ${where} ORDER BY ${OPEN} DESC, requested_at DESC, id LIMIT $3 OFFSET $4`,
    [...params, input.pageSize, (input.page - 1) * input.pageSize],
  );
  return { rows, total: Number(counted[0]?.total ?? 0) };
}

/** One row, locked: approve, decline and end of the same request serialise here. */
export async function lock(client: PoolClient, id: string, companyId: string | null): Promise<SupportAccessRow | null> {
  const { rows } = await client.query<SupportAccessRow>(
    `SELECT ${COLUMNS} FROM support_accesses WHERE id = $1 AND ($2::uuid IS NULL OR company_id = $2) FOR UPDATE`,
    [id, companyId],
  );
  return rows[0] ?? null;
}

/** Closes this person's unanswered old request, so it does not block a new one. */
export async function withdrawStale(client: PoolClient, userId: string, companyId: string): Promise<void> {
  await client.query(
    `UPDATE support_accesses SET status = 'withdrawn', ended_by = requested_by, ended_at = now()
      WHERE requested_by = $1 AND company_id = $2 AND status = 'requested' AND ${STALE}`,
    [userId, companyId],
  );
}

/** Null when this person already has a request waiting at this company (the partial unique index). */
export async function insert(client: PoolClient, input: { companyId: string; requestedBy: string; reason: string }): Promise<SupportAccessRow | null> {
  const { rows } = await client.query<SupportAccessRow>(
    `INSERT INTO support_accesses (company_id, requested_by, reason) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING ${COLUMNS}`,
    [input.companyId, input.requestedBy, input.reason],
  );
  return rows[0] ?? null;
}

export async function decide(client: PoolClient, id: string, decision: 'approved' | 'declined', userId: string): Promise<SupportAccessRow> {
  const { rows } = await client.query<SupportAccessRow>(
    `UPDATE support_accesses
        SET status = $2::support_access_status, decided_by = $3, decided_at = now(),
            expires_at = CASE WHEN $2 = 'approved' THEN now() + interval '${SUPPORT_ACCESS_HOURS} hours' END
      WHERE id = $1 RETURNING ${COLUMNS}`,
    [id, decision, userId],
  );
  return rows[0] as SupportAccessRow;
}

export async function finish(client: PoolClient, id: string, status: 'withdrawn' | 'ended', userId: string): Promise<SupportAccessRow> {
  const { rows } = await client.query<SupportAccessRow>(
    `UPDATE support_accesses SET status = $2::support_access_status, ended_by = $3, ended_at = now() WHERE id = $1 RETURNING ${COLUMNS}`,
    [id, status, userId],
  );
  return rows[0] as SupportAccessRow;
}
