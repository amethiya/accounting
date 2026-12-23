import type { SignOffCounts, SignOffFigures, SignOffKind, SignOffStatus } from '@books/shared';
import type { PoolClient } from 'pg';

import { escapeLike } from '../../lib/sql.js';

/** SQL for sign-offs (0079). No business rules; a database trigger keeps the figures and the decision as they were. */
export interface SignOffRow {
  id: string;
  companyId: string;
  companyName: string;
  caFirmId: string;
  firmName: string;
  kind: SignOffKind;
  period: string;
  dateFrom: string;
  dateTo: string;
  figuresHash: string;
  status: SignOffStatus;
  approvalVoid: boolean;
  message: string | null;
  dueOn: string | null;
  requestedBy: string;
  requestedByName: string;
  requestedAt: Date;
  decidedByName: string | null;
  decidedAt: Date | null;
  decisionNote: string | null;
  endedAt: Date | null;
}

const SELECT = `SELECT s.id, s.company_id AS "companyId", c.name AS "companyName", s.ca_firm_id AS "caFirmId", f.name AS "firmName", s.kind, s.period,
    s.date_from::text AS "dateFrom", s.date_to::text AS "dateTo", s.figures_hash AS "figuresHash", s.status, s.approval_void AS "approvalVoid", s.message, s.due_on::text AS "dueOn",
    s.requested_by AS "requestedBy", r.full_name AS "requestedByName", s.requested_at AS "requestedAt", s.decided_name AS "decidedByName", s.decided_at AS "decidedAt",
    s.decision_note AS "decisionNote", s.ended_at AS "endedAt"
  FROM sign_offs s JOIN companies c ON c.id = s.company_id JOIN ca_firms f ON f.id = s.ca_firm_id JOIN users r ON r.id = s.requested_by`;

export interface ListFilter {
  status?: SignOffStatus | undefined;
  kind?: SignOffKind | undefined;
  search?: string | undefined;
  page: number;
  pageSize: number;
}

export async function list(client: PoolClient, companyIds: string[], q: ListFilter): Promise<{ rows: SignOffRow[]; total: number; counts: SignOffCounts }> {
  const params: unknown[] = [companyIds];
  let where = 's.company_id = ANY($1::uuid[])';
  const add = (value: unknown, clause: (p: string) => string): void => {
    params.push(value);
    where += ` AND ${clause(`$${params.length}`)}`;
  };
  if (q.kind) add(q.kind, (p) => `s.kind = ${p}`);
  if (q.search) add(`%${escapeLike(q.search)}%`, (p) => `c.name ILIKE ${p}`);
  const found = await client.query<{ status: SignOffStatus; n: number }>(`SELECT s.status, count(*)::int AS n FROM sign_offs s JOIN companies c ON c.id = s.company_id WHERE ${where} GROUP BY s.status`, params);
  const counts: SignOffCounts = { waiting: 0, approved: 0, changes_asked: 0, cancelled: 0, outdated: 0 };
  for (const r of found.rows) counts[r.status] = r.n;
  const total = q.status ? counts[q.status] : found.rows.reduce((n, r) => n + r.n, 0);
  if (q.status) add(q.status, (p) => `s.status = ${p}`);
  const { rows } = await client.query<SignOffRow>(`${SELECT} WHERE ${where} ORDER BY s.requested_at DESC, s.id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, q.pageSize, (q.page - 1) * q.pageSize]);
  return { rows, total, counts };
}

export async function find(client: PoolClient, companyId: string, id: string, forUpdate = false): Promise<SignOffRow | null> {
  const { rows } = await client.query<SignOffRow>(`${SELECT} WHERE s.company_id = $1 AND s.id = $2${forUpdate ? ' FOR UPDATE OF s' : ''}`, [companyId, id]);
  return rows[0] ?? null;
}

export async function findFigures(client: PoolClient, companyId: string, id: string): Promise<SignOffFigures> {
  const { rows } = await client.query<{ figures: SignOffFigures }>('SELECT figures FROM sign_offs WHERE company_id = $1 AND id = $2', [companyId, id]);
  return rows[0]!.figures;
}

/** The ones that still count: waiting, and approved ones no older than `approvedSince`. */
export async function listLive(client: PoolClient, companyId: string, approvedSince: Date): Promise<SignOffRow[]> {
  const { rows } = await client.query<SignOffRow>(`${SELECT} WHERE s.company_id = $1 AND (s.status = 'waiting' OR (s.status = 'approved' AND s.decided_at >= $2)) ORDER BY s.requested_at`, [companyId, approvedSince]);
  return rows;
}

/** Null when a live one for the same kind and period is already there. */
export async function insert(
  client: PoolClient,
  s: { companyId: string; caFirmId: string; kind: SignOffKind; period: string; dateFrom: string; dateTo: string; figures: SignOffFigures; hash: string; message: string | null; dueOn: string | null; userId: string },
): Promise<string | null> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO sign_offs (company_id, ca_firm_id, kind, period, date_from, date_to, figures, figures_hash, message, due_on, requested_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     ON CONFLICT (company_id, kind, period) WHERE status IN ('waiting', 'approved') DO NOTHING RETURNING id`,
    [s.companyId, s.caFirmId, s.kind, s.period, s.dateFrom, s.dateTo, JSON.stringify(s.figures), s.hash, s.message, s.dueOn, s.userId],
  );
  return rows[0]?.id ?? null;
}

/** The name is copied, so a later change of name or account does not rewrite who approved. */
export async function decide(client: PoolClient, companyId: string, id: string, d: { status: 'approved' | 'changes_asked'; note: string | null; userId: string }): Promise<void> {
  await client.query(
    `UPDATE sign_offs SET status = $3, decision_note = $4, decided_by = $5, decided_name = (SELECT full_name FROM users WHERE id = $5), decided_at = now(),
       ended_at = CASE WHEN $3 = 'changes_asked' THEN now() END, updated_at = now()
     WHERE company_id = $1 AND id = $2`,
    [companyId, id, d.status, d.note, d.userId],
  );
}

/** True when this call ended it (another request may have been first). */
export async function end(client: PoolClient, companyId: string, id: string, status: 'cancelled' | 'outdated'): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE sign_offs SET status = $3, approval_void = (status = 'approved'), ended_at = now(), updated_at = now()
      WHERE company_id = $1 AND id = $2 AND (status = 'waiting' OR (status = 'approved' AND $3 = 'outdated'))`,
    [companyId, id, status],
  );
  return rowCount === 1;
}
