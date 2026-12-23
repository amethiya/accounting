import type { TaskClientRow, TaskPriority, TaskStatus } from '@books/shared';
import { TASK_DUE_SOON_DAYS } from '@books/shared';
import type { PoolClient } from 'pg';

import type { Person, TaskRow, TaskScope } from './tasks.types.js';

/**
 * T-2601 / T-2603 - SQL only (HANDOFF section 3.1). Every statement is scoped to the verified firm on top of RLS, and a task
 * for a client is visible only while the firm's engagement with that client is active.
 */

export const TODAY_IST = `(now() AT TIME ZONE 'Asia/Kolkata')::date`;

export class Params {
  readonly values: unknown[] = [];
  add(v: unknown): string {
    this.values.push(v);
    return `$${this.values.length}`;
  }
}

export const likeOf = (search: string): string => `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

const OVERDUE = `(t.status <> 'done' AND t.due_on < ${TODAY_IST})`;
const DUE_SOON = `(t.status <> 'done' AND t.due_on BETWEEN ${TODAY_IST} AND ${TODAY_IST} + ${TASK_DUE_SOON_DAYS})`;

/** Clients the person can reach: active engagements, and without firm-wide reach only those they are assigned to. */
function reachableClients(p: Params, s: TaskScope): string {
  const firm = p.add(s.firmId);
  const staff = s.firmWide
    ? ''
    : ` AND EXISTS (SELECT 1 FROM ca_firm_client_staff st WHERE st.engagement_id = e.id AND st.user_id = ${p.add(s.userId)}::uuid)`;
  return `SELECT e.company_id FROM ca_firm_clients e WHERE e.ca_firm_id = ${firm}::uuid AND e.status = 'active'${staff}`;
}

/** The visibility rule of every task read. The firm's own work (no client) is private to its creator and assignee unless firm-wide. */
function visibility(p: Params, s: TaskScope): string[] {
  const own = s.firmWide ? 't.company_id IS NULL' : `(t.company_id IS NULL AND ${p.add(s.userId)}::uuid IN (t.assignee_id, t.created_by))`;
  return [`t.ca_firm_id = ${p.add(s.firmId)}::uuid`, 't.deleted_at IS NULL', `(${own} OR t.company_id IN (${reachableClients(p, s)}))`];
}

interface TaskDbRow {
  id: string;
  seq: number;
  company_id: string | null;
  company_name: string | null;
  title: string;
  notes: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  due_on: string | null;
  overdue: boolean | null;
  due_soon: boolean | null;
  assignee_id: string | null;
  assignee_name: string | null;
  period_frequency: 'monthly' | 'quarterly' | 'yearly' | null;
  period_start: string | null;
  created_by: string;
  creator_name: string;
  created_at: Date;
  completed_at: Date | null;
  steps: number;
  steps_done: number;
  comments: number;
  version: number;
}

const COLUMNS = `t.id, t.seq, t.company_id, c.name AS company_name, t.title, t.notes, t.status, t.priority, t.due_on::text AS due_on,
  ${OVERDUE} AS overdue, ${DUE_SOON} AS due_soon, t.assignee_id, a.full_name AS assignee_name, t.period_frequency,
  t.period_start::text AS period_start, t.created_by, m.full_name AS creator_name, t.created_at, t.completed_at, t.version,
  s.total AS steps, s.done AS steps_done, (SELECT count(*)::int FROM firm_task_comments k WHERE k.task_id = t.id AND k.deleted_at IS NULL) AS comments`;
const FROM = `FROM firm_tasks t
  LEFT JOIN companies c ON c.id = t.company_id
  LEFT JOIN users a ON a.id = t.assignee_id
  JOIN users m ON m.id = t.created_by
  CROSS JOIN LATERAL (SELECT count(*)::int AS total, count(k.done_at)::int AS done FROM firm_task_steps k WHERE k.task_id = t.id AND k.deleted_at IS NULL) s`;

const toTask = (r: TaskDbRow): TaskRow => ({
  id: r.id,
  seq: r.seq,
  company: r.company_id !== null ? { id: r.company_id, name: r.company_name ?? '' } : null,
  title: r.title,
  notes: r.notes,
  status: r.status,
  priority: r.priority,
  dueOn: r.due_on,
  overdue: r.overdue ?? false,
  dueSoon: r.due_soon ?? false,
  assignee: r.assignee_id !== null ? { id: r.assignee_id, name: r.assignee_name ?? '' } : null,
  period: r.period_frequency !== null && r.period_start !== null ? { frequency: r.period_frequency, start: r.period_start } : null,
  createdBy: { id: r.created_by, name: r.creator_name },
  createdAt: r.created_at.toISOString(),
  completedAt: r.completed_at?.toISOString() ?? null,
  steps: { total: r.steps, done: r.steps_done },
  comments: r.comments,
  version: r.version,
});

export async function today(client: PoolClient): Promise<string> {
  const { rows } = await client.query<{ d: string }>(`SELECT ${TODAY_IST}::text AS d`);
  return rows[0]!.d;
}

/** Serialises numbering per firm. Released at COMMIT. */
export async function lockNumbering(client: PoolClient, firmId: string): Promise<void> {
  await client.query(`SELECT pg_advisory_xact_lock(hashtext('firm_tasks'), hashtext($1))`, [firmId]);
}

export interface TaskFilter {
  status?: TaskStatus;
  companyId?: string;
  assignee?: string;
  due?: 'overdue' | 'soon';
  priority?: TaskPriority;
  search?: string;
}

export async function list(
  client: PoolClient,
  s: TaskScope,
  f: TaskFilter,
  sort: 'dueOn:asc' | 'completedAt:desc',
  page: number,
  pageSize: number,
): Promise<{ rows: TaskRow[]; total: number }> {
  const p = new Params();
  const parts = visibility(p, s);
  if (f.status) parts.push(`t.status = ${p.add(f.status)}`);
  else parts.push(`t.status <> 'done'`);
  if (f.companyId) parts.push(`t.company_id = ${p.add(f.companyId)}::uuid`);
  if (f.assignee === 'none') parts.push('t.assignee_id IS NULL');
  else if (f.assignee) parts.push(`t.assignee_id = ${p.add(f.assignee === 'me' ? s.userId : f.assignee)}::uuid`);
  if (f.due) parts.push(f.due === 'overdue' ? OVERDUE : DUE_SOON);
  if (f.priority) parts.push(`t.priority = ${p.add(f.priority)}`);
  if (f.search) {
    const like = p.add(likeOf(f.search));
    parts.push(`(t.title ILIKE ${like} OR ('T-' || t.seq::text) ILIKE ${like} OR c.name ILIKE ${like})`);
  }
  const where = parts.join(' AND ');
  const total = await client.query<{ n: number }>(`SELECT count(*)::int AS n ${FROM} WHERE ${where}`, p.values);
  const order =
    sort === 'completedAt:desc'
      ? 't.completed_at DESC NULLS LAST, t.id'
      : `t.due_on ASC NULLS LAST, CASE t.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, t.seq`;
  const { rows } = await client.query<TaskDbRow>(
    `SELECT ${COLUMNS} ${FROM} WHERE ${where} ORDER BY ${order} LIMIT ${p.add(pageSize)} OFFSET ${p.add((page - 1) * pageSize)}`,
    p.values,
  );
  return { rows: rows.map(toTask), total: total.rows[0]!.n };
}

export async function findVisible(client: PoolClient, s: TaskScope, id: string, forUpdate = false): Promise<TaskRow | null> {
  const p = new Params();
  const where = [...visibility(p, s), `t.id = ${p.add(id)}::uuid`].join(' AND ');
  const { rows } = await client.query<TaskDbRow>(`SELECT ${COLUMNS} ${FROM} WHERE ${where}${forUpdate ? ' FOR UPDATE OF t' : ''}`, p.values);
  return rows[0] ? toTask(rows[0]) : null;
}

export interface NewTask {
  firmId: string;
  companyId: string | null;
  title: string;
  notes: string | null;
  priority: TaskPriority;
  dueOn: string | null;
  assigneeId: string | null;
  createdBy: string;
}

/** Call `lockNumbering` first. */
export async function insert(client: PoolClient, n: NewTask): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO firm_tasks (ca_firm_id, seq, company_id, title, notes, priority, due_on, assignee_id, created_by)
     VALUES ($1, (SELECT COALESCE(MAX(seq), 0) + 1 FROM firm_tasks WHERE ca_firm_id = $1), $2, $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [n.firmId, n.companyId, n.title, n.notes, n.priority, n.dueOn, n.assigneeId, n.createdBy],
  );
  return rows[0]!.id;
}

export interface TaskPatch {
  title: string;
  notes: string | null;
  priority: TaskPriority;
  dueOn: string | null;
  assigneeId: string | null;
  status: TaskStatus;
}

/** Writes the whole editable state. `completed_at` follows the status and is kept when a done task is edited. */
export async function update(client: PoolClient, firmId: string, id: string, userId: string, v: TaskPatch): Promise<void> {
  await client.query(
    `UPDATE firm_tasks
        SET title = $3, notes = $4, priority = $5, due_on = $6, assignee_id = $7, status = $8,
            completed_at = CASE WHEN $8 = 'done' THEN COALESCE(completed_at, now()) END,
            completed_by = CASE WHEN $8 = 'done' THEN COALESCE(completed_by, $9::uuid) END,
            version = version + 1, updated_at = now()
      WHERE ca_firm_id = $1 AND id = $2`,
    [firmId, id, v.title, v.notes, v.priority, v.dueOn, v.assigneeId, v.status, userId],
  );
}

export async function softDelete(client: PoolClient, firmId: string, id: string, userId: string): Promise<void> {
  await client.query(`UPDATE firm_tasks SET deleted_at = now(), deleted_by = $3, version = version + 1, updated_at = now() WHERE ca_firm_id = $1 AND id = $2`, [firmId, id, userId]);
}

export async function summary(client: PoolClient, s: TaskScope): Promise<{ mine: number; overdue: number; dueSoon: number; unassigned: number }> {
  const p = new Params();
  const where = visibility(p, s).join(' AND ');
  const { rows } = await client.query<{ mine: number; overdue: number; due_soon: number; unassigned: number }>(
    `SELECT count(*) FILTER (WHERE t.assignee_id = ${p.add(s.userId)}::uuid)::int AS mine,
            count(*) FILTER (WHERE ${OVERDUE})::int AS overdue,
            count(*) FILTER (WHERE ${DUE_SOON})::int AS due_soon,
            count(*) FILTER (WHERE t.assignee_id IS NULL)::int AS unassigned
       FROM firm_tasks t WHERE ${where} AND t.status <> 'done'`,
    p.values,
  );
  const r = rows[0]!;
  return { mine: r.mine, overdue: r.overdue, dueSoon: r.due_soon, unassigned: r.unassigned };
}

export async function isReachableClient(client: PoolClient, s: TaskScope, companyId: string): Promise<boolean> {
  const p = new Params();
  const reach = reachableClients(p, s);
  const { rows } = await client.query<{ ok: boolean }>(`SELECT ${p.add(companyId)}::uuid IN (${reach}) AS ok`, p.values);
  return rows[0]!.ok;
}

/** Which of these companies the firm is actively engaged with. */
export async function engagedCompanies(client: PoolClient, firmId: string, companyIds: string[]): Promise<Set<string>> {
  const { rows } = await client.query<{ company_id: string }>(
    `SELECT company_id FROM ca_firm_clients WHERE ca_firm_id = $1 AND status = 'active' AND company_id = ANY($2::uuid[])`,
    [firmId, companyIds],
  );
  return new Set(rows.map((r) => r.company_id));
}

/** Open tasks per person, counting only what the caller can see. */
export async function openByAssignee(client: PoolClient, s: TaskScope): Promise<Map<string, number>> {
  const p = new Params();
  const where = visibility(p, s).join(' AND ');
  const { rows } = await client.query<{ id: string; n: number }>(
    `SELECT t.assignee_id AS id, count(*)::int AS n FROM firm_tasks t WHERE ${where} AND t.status <> 'done' AND t.assignee_id IS NOT NULL GROUP BY 1`,
    p.values,
  );
  return new Map(rows.map((r) => [r.id, r.n]));
}

/** T-2731: open work with a due date up to `to`, late first and then per week counted from today (week 0 = the next seven days). */
export async function openByWeek(client: PoolClient, s: TaskScope, weeks: number): Promise<{ week: number; count: number }[]> {
  const p = new Params();
  const where = visibility(p, s).join(' AND ');
  const { rows } = await client.query<{ week: number; count: number }>(
    `SELECT CASE WHEN ${OVERDUE} THEN -1 ELSE (t.due_on - ${TODAY_IST}) / 7 END AS week, count(*)::int AS count
       FROM firm_tasks t
      WHERE ${where} AND t.status <> 'done' AND t.due_on < ${TODAY_IST} + ${p.add(weeks * 7)}::int
      GROUP BY 1 ORDER BY 1`,
    p.values,
  );
  return rows;
}

/** T-2731: open work per person, late and not late; work nobody has yet has a null person. Most work first. */
export async function openByPerson(client: PoolClient, s: TaskScope): Promise<{ id: string | null; name: string | null; late: number; onTime: number }[]> {
  const p = new Params();
  const where = visibility(p, s).join(' AND ');
  const { rows } = await client.query<{ id: string | null; name: string | null; late: number; on_time: number }>(
    `SELECT a.id, a.full_name AS name, count(*) FILTER (WHERE ${OVERDUE})::int AS late, count(*) FILTER (WHERE NOT COALESCE(${OVERDUE}, false))::int AS on_time
       FROM firm_tasks t LEFT JOIN users a ON a.id = t.assignee_id
      WHERE ${where} AND t.status <> 'done'
      GROUP BY 1, 2 ORDER BY count(*) DESC, 2 NULLS LAST, 1`,
    p.values,
  );
  return rows.map((r) => ({ id: r.id, name: r.name, late: r.late, onTime: r.on_time }));
}

// -------------------------------------------------------------- every client (T-2603)

export type ClientShow = 'all' | 'overdue' | 'soon' | 'unassigned' | 'none';
export type ClientTaskRow = Omit<TaskClientRow, 'toReview' | 'openRequests'>;

interface ClientDbRow {
  company_id: string;
  name: string;
  gstin: string | null;
  open: number;
  overdue: number;
  due_soon: number;
  unassigned: number;
  done_month: number;
  next: { id: string; title: string; dueOn: string; overdue: boolean; assignee: Person | null } | null;
  staff: Person[];
}

const SHOW: Record<ClientShow, string> = { all: 'true', overdue: 'n.overdue > 0', soon: 'n.due_soon > 0', unassigned: 'n.unassigned > 0', none: 'n.open = 0' };

/** One row per reachable client, tasks or not, so a client nobody is working on is visible too. */
function clientCounts(p: Params, s: TaskScope): string {
  const reach = reachableClients(p, s);
  return `SELECT c.id AS company_id, c.name, c.gstin,
      count(t.id) FILTER (WHERE t.status <> 'done')::int AS open,
      count(t.id) FILTER (WHERE ${OVERDUE})::int AS overdue,
      count(t.id) FILTER (WHERE ${DUE_SOON})::int AS due_soon,
      count(t.id) FILTER (WHERE t.status <> 'done' AND t.assignee_id IS NULL)::int AS unassigned,
      count(t.id) FILTER (WHERE t.completed_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')::int AS done_month,
      min(t.due_on) FILTER (WHERE t.status <> 'done') AS next_due
    FROM companies c
    LEFT JOIN firm_tasks t ON t.company_id = c.id AND t.ca_firm_id = ${p.add(s.firmId)}::uuid AND t.deleted_at IS NULL
   WHERE c.id IN (${reach})
   GROUP BY c.id, c.name, c.gstin`;
}

export async function listClients(
  client: PoolClient,
  s: TaskScope,
  q: { show: ClientShow; search?: string; sort: 'urgency' | 'name'; page: number; pageSize: number },
): Promise<{ rows: ClientTaskRow[]; total: number }> {
  const p = new Params();
  const counts = clientCounts(p, s);
  const parts = [SHOW[q.show]];
  if (q.search) {
    const like = p.add(likeOf(q.search));
    parts.push(`(n.name ILIKE ${like} OR n.gstin ILIKE ${like})`);
  }
  const where = parts.join(' AND ');
  const total = await client.query<{ n: number }>(`WITH n AS (${counts}) SELECT count(*)::int AS n FROM n WHERE ${where}`, p.values);
  const order = q.sort === 'name' ? 'n.name, n.company_id' : '(n.overdue > 0) DESC, n.next_due ASC NULLS LAST, n.name, n.company_id';
  const firm = p.add(s.firmId);
  const { rows } = await client.query<ClientDbRow>(
    `WITH n AS (${counts})
     SELECT n.company_id, n.name, n.gstin, n.open, n.overdue, n.due_soon, n.unassigned, n.done_month,
            (SELECT jsonb_build_object('id', t.id, 'title', t.title, 'dueOn', t.due_on::text, 'overdue', ${OVERDUE},
                      'assignee', CASE WHEN u.id IS NULL THEN NULL ELSE jsonb_build_object('id', u.id, 'name', u.full_name) END)
               FROM firm_tasks t LEFT JOIN users u ON u.id = t.assignee_id
              WHERE t.ca_firm_id = ${firm}::uuid AND t.company_id = n.company_id AND t.deleted_at IS NULL AND t.status <> 'done' AND t.due_on IS NOT NULL
              ORDER BY t.due_on, t.seq LIMIT 1) AS next,
            COALESCE((SELECT jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name) ORDER BY u.full_name, u.id)
               FROM ca_firm_client_staff st JOIN users u ON u.id = st.user_id
              WHERE st.ca_firm_id = ${firm}::uuid AND st.company_id = n.company_id
                AND EXISTS (SELECT 1 FROM user_role_assignments a WHERE a.user_id = u.id AND a.scope_type = 'ca_firm' AND a.scope_id = ${firm}::uuid)), '[]'::jsonb) AS staff
       FROM n WHERE ${where} ORDER BY ${order} LIMIT ${p.add(q.pageSize)} OFFSET ${p.add((q.page - 1) * q.pageSize)}`,
    p.values,
  );
  return {
    total: total.rows[0]!.n,
    rows: rows.map((r) => ({
      company: { id: r.company_id, name: r.name, gstin: r.gstin },
      staff: r.staff,
      open: r.open,
      overdue: r.overdue,
      dueSoon: r.due_soon,
      unassigned: r.unassigned,
      doneThisMonth: r.done_month,
      next: r.next,
    })),
  };
}

export async function clientTotals(client: PoolClient, s: TaskScope): Promise<{ clients: number; overdue: number; soon: number; unassigned: number; none: number }> {
  const p = new Params();
  const { rows } = await client.query<{ clients: number; overdue: number; soon: number; unassigned: number; none: number }>(
    `WITH n AS (${clientCounts(p, s)})
     SELECT count(*)::int AS clients,
            count(*) FILTER (WHERE ${SHOW.overdue})::int AS overdue,
            count(*) FILTER (WHERE ${SHOW.soon})::int AS soon,
            count(*) FILTER (WHERE ${SHOW.unassigned})::int AS unassigned,
            count(*) FILTER (WHERE ${SHOW.none})::int AS none
       FROM n`,
    p.values,
  );
  return rows[0]!;
}
