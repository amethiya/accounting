import type { FollowUpStatus, OutstandingSide } from '@books/shared';
import type { PoolClient } from 'pg';

/** `payment_follow_ups` SQL (T-1712 D8). Every statement carries an explicit company on top of forced RLS. */

export interface FollowUpRow {
  id: string;
  companyId: string;
  partyId: string;
  side: OutstandingSide;
  dueOn: string;
  note: string;
  assignedTo: string;
  status: FollowUpStatus;
  closedAt: Date | null;
  closedBy: string | null;
  version: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

interface Raw {
  id: string;
  company_id: string;
  party_id: string;
  side: OutstandingSide;
  due_on: string;
  note: string;
  assigned_to: string;
  status: FollowUpStatus;
  closed_at: Date | null;
  closed_by: string | null;
  version: number;
  created_by: string;
  created_at: Date;
  updated_at: Date;
}

const COLUMNS = `id, company_id, party_id, side, due_on::text AS due_on, note, assigned_to, status, closed_at, closed_by,
  version, created_by, created_at, updated_at`;

const toRow = (r: Raw): FollowUpRow => ({
  id: r.id,
  companyId: r.company_id,
  partyId: r.party_id,
  side: r.side,
  dueOn: r.due_on,
  note: r.note,
  assignedTo: r.assigned_to,
  status: r.status,
  closedAt: r.closed_at,
  closedBy: r.closed_by,
  version: r.version,
  createdBy: r.created_by,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export async function insert(
  client: PoolClient,
  input: { companyId: string; partyId: string; side: OutstandingSide; dueOn: string; note: string; assignedTo: string; createdBy: string },
): Promise<FollowUpRow> {
  const { rows } = await client.query<Raw>(
    `INSERT INTO payment_follow_ups (company_id, party_id, side, due_on, note, assigned_to, created_by)
     VALUES ($1, $2, $3, $4::date, $5, $6, $7) RETURNING ${COLUMNS}`,
    [input.companyId, input.partyId, input.side, input.dueOn, input.note, input.assignedTo, input.createdBy],
  );
  return toRow(rows[0]!);
}

/** A follow-up of this side (an id used on the other side's route is simply absent). `lock` takes FOR UPDATE. */
export async function findOnSide(client: PoolClient, companyId: string, side: OutstandingSide, id: string, lock = false): Promise<FollowUpRow | null> {
  const { rows } = await client.query<Raw>(
    `SELECT ${COLUMNS} FROM payment_follow_ups WHERE company_id = $1 AND side = $2 AND id = $3${lock ? ' FOR UPDATE' : ''}`,
    [companyId, side, id],
  );
  return rows[0] ? toRow(rows[0]) : null;
}

export async function update(
  client: PoolClient,
  companyId: string,
  id: string,
  expectedVersion: number,
  patch: { dueOn?: string | undefined; note?: string | undefined; assignedTo?: string | undefined },
): Promise<FollowUpRow | null> {
  const { rows } = await client.query<Raw>(
    `UPDATE payment_follow_ups
        SET due_on = coalesce($4::date, due_on), note = coalesce($5, note), assigned_to = coalesce($6::uuid, assigned_to),
            version = version + 1, updated_at = now()
      WHERE company_id = $1 AND id = $2 AND version = $3 AND status = 'open'
      RETURNING ${COLUMNS}`,
    [companyId, id, expectedVersion, patch.dueOn ?? null, patch.note ?? null, patch.assignedTo ?? null],
  );
  return rows[0] ? toRow(rows[0]) : null;
}

export async function close(
  client: PoolClient,
  companyId: string,
  id: string,
  expectedVersion: number,
  outcome: 'done' | 'cancelled',
  userId: string,
): Promise<FollowUpRow | null> {
  const { rows } = await client.query<Raw>(
    `UPDATE payment_follow_ups
        SET status = $4, closed_at = now(), closed_by = $5, version = version + 1, updated_at = now()
      WHERE company_id = $1 AND id = $2 AND version = $3 AND status = 'open'
      RETURNING ${COLUMNS}`,
    [companyId, id, expectedVersion, outcome, userId],
  );
  return rows[0] ? toRow(rows[0]) : null;
}

export interface FollowUpFilter {
  /** Sides the caller may see (never empty). */
  sides: OutstandingSide[];
  status: FollowUpStatus;
  assignedTo?: string | undefined;
  dueBy?: string | undefined;
  partyId?: string | undefined;
}

export async function list(client: PoolClient, companyId: string, filter: FollowUpFilter, page: number, pageSize: number): Promise<{ rows: FollowUpRow[]; total: number }> {
  const where = ['company_id = $1', 'side = ANY($2::text[])', 'status = $3'];
  const params: unknown[] = [companyId, filter.sides, filter.status];
  const add = (sql: string, value: unknown): void => {
    params.push(value);
    where.push(sql.replace('?', `$${params.length}`));
  };
  if (filter.assignedTo) add('assigned_to = ?::uuid', filter.assignedTo);
  if (filter.dueBy) add('due_on <= ?::date', filter.dueBy);
  if (filter.partyId) add('party_id = ?::uuid', filter.partyId);
  const clause = where.join(' AND ');
  const count = await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM payment_follow_ups WHERE ${clause}`, params);
  const { rows } = await client.query<Raw>(
    `SELECT ${COLUMNS} FROM payment_follow_ups WHERE ${clause}
     ORDER BY due_on, created_at, id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, (page - 1) * pageSize],
  );
  return { rows: rows.map(toRow), total: Number(count.rows[0]!.n) };
}

/** D9: counts of open follow-ups on the sides the caller may see, by due date against the IST `today`. */
export async function summary(
  client: PoolClient,
  companyId: string,
  sides: OutstandingSide[],
  userId: string,
  today: string,
): Promise<{ dueToday: number; overdue: number; assignedToMeDue: number }> {
  const { rows } = await client.query<{ due_today: string; overdue: string; mine: string }>(
    `SELECT count(*) FILTER (WHERE due_on = $4::date)::text AS due_today,
            count(*) FILTER (WHERE due_on < $4::date)::text AS overdue,
            count(*) FILTER (WHERE due_on <= $4::date AND assigned_to = $3::uuid)::text AS mine
       FROM payment_follow_ups WHERE company_id = $1 AND side = ANY($2::text[]) AND status = 'open'`,
    [companyId, sides, userId, today],
  );
  const r = rows[0]!;
  return { dueToday: Number(r.due_today), overdue: Number(r.overdue), assignedToMeDue: Number(r.mine) };
}

/** D10: the earliest open follow-up per party on one side. */
export async function earliestOpenByParty(
  client: PoolClient,
  companyId: string,
  side: OutstandingSide,
  partyIds: string[],
): Promise<Map<string, { id: string; dueOn: string }>> {
  if (partyIds.length === 0) return new Map();
  const { rows } = await client.query<{ party_id: string; id: string; due_on: string }>(
    `SELECT DISTINCT ON (party_id) party_id, id, due_on::text AS due_on FROM payment_follow_ups
      WHERE company_id = $1 AND side = $2 AND status = 'open' AND party_id = ANY($3::uuid[])
      ORDER BY party_id, due_on, created_at, id`,
    [companyId, side, partyIds],
  );
  return new Map(rows.map((r) => [r.party_id, { id: r.id, dueOn: r.due_on }]));
}

/** T-2601: open follow-ups due in `from`..`to` (inclusive), for the daily due-date check. */
export async function listOpenDueBetween(client: PoolClient, companyId: string, from: string, to: string): Promise<FollowUpRow[]> {
  const { rows } = await client.query<Raw>(
    `SELECT ${COLUMNS} FROM payment_follow_ups WHERE company_id = $1 AND status = 'open' AND due_on BETWEEN $2::date AND $3::date ORDER BY due_on, id`,
    [companyId, from, to],
  );
  return rows.map(toRow);
}
