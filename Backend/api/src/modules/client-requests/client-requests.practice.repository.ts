import type { ClientRequestLinkSummary } from '@books/shared';
import type { PoolClient } from 'pg';

/**
 * T-1803 - SQL only (HANDOFF section 3.1). Every statement is scoped to the verified firm (`ca_firm_id`) and to its
 * actively engaged clients, on top of the RLS firm branch. Reads only; the tables belong to this module.
 */

export interface PracticeScope {
  firmId: string;
  userId: string;
  /** True when the caller lacks firm-wide reach: only the clients they are assigned to (T-1101 staff rule). */
  staffOnly: boolean;
  /** Link types the caller's firm role may see (T-1801 D6). */
  visibleLinkTypes: string[];
}

export interface PracticeListFilter {
  statuses: string[];
  kinds?: string[];
  waitingOn?: 'client' | 'practice';
  companyId?: string;
  overdue?: boolean;
  search?: string;
}

export type PracticeSortKey = 'lastActivity:desc' | 'dueOn:asc' | 'createdAt:desc';

export interface PracticeRequestDbRow {
  id: string;
  company_id: string;
  company_name: string;
  seq: number;
  kind: 'query' | 'document' | 'question';
  status: 'open' | 'resolved' | 'cancelled';
  waiting_on: 'client' | 'practice';
  raised_side: 'client' | 'practice';
  ca_firm_id: string;
  title: string;
  priority: 'normal' | 'high';
  due_on: string | null;
  overdue: boolean;
  period_label: string | null;
  link_type: string | null;
  link_id: string | null;
  linked_summary: ClientRequestLinkSummary | null;
  last_message_at: Date;
  shared_message_count: number;
  file_count: number;
  version: number;
  created_by: string;
  created_at: Date;
}

const TODAY_IST = `(now() AT TIME ZONE 'Asia/Kolkata')::date`;

class Params {
  readonly values: unknown[] = [];
  add(v: unknown): string {
    this.values.push(v);
    return `$${this.values.length}`;
  }
}

/** The visibility predicate shared by all three reads: firm, active engagement, staff rule, link filter. */
function visibility(p: Params, s: PracticeScope): string[] {
  const firm = p.add(s.firmId);
  const parts = [
    `r.ca_firm_id = ${firm}::uuid`,
    `EXISTS (SELECT 1 FROM ca_firm_clients e WHERE e.ca_firm_id = r.ca_firm_id AND e.company_id = r.company_id AND e.status = 'active')`,
    `(r.link_type IS NULL OR r.link_type = ANY(${p.add(s.visibleLinkTypes)}::text[]))`,
  ];
  if (s.staffOnly) {
    parts.push(`r.company_id IN (SELECT st.company_id FROM ca_firm_client_staff st WHERE st.user_id = ${p.add(s.userId)}::uuid AND st.ca_firm_id = ${firm}::uuid)`);
  }
  return parts;
}

export async function list(
  client: PoolClient,
  s: PracticeScope,
  f: PracticeListFilter,
  sort: PracticeSortKey,
  page: number,
  pageSize: number,
): Promise<{ rows: PracticeRequestDbRow[]; total: number }> {
  const p = new Params();
  const parts = visibility(p, s);
  // A literal equality (not `= ANY($n)`) lets the planner prove the partial `client_requests_firm_idx` (`WHERE status = 'open'`).
  if (f.statuses.length === 1 && f.statuses[0] === 'open') parts.push(`r.status = 'open'`);
  else parts.push(`r.status = ANY(${p.add(f.statuses)}::text[])`);
  if (f.kinds?.length) parts.push(`r.kind = ANY(${p.add(f.kinds)}::text[])`);
  if (f.waitingOn) parts.push(`r.status = 'open'`, `r.waiting_on = ${p.add(f.waitingOn)}`);
  if (f.companyId) parts.push(`r.company_id = ${p.add(f.companyId)}::uuid`);
  if (f.overdue) parts.push(`(r.status = 'open' AND r.due_on IS NOT NULL AND r.due_on < ${TODAY_IST})`);
  if (f.search) {
    const like = p.add(`%${f.search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    parts.push(`(r.title ILIKE ${like} OR ('REQ-' || r.seq::text) ILIKE ${like} OR (r.linked_summary->>'number') ILIKE ${like} OR c.name ILIKE ${like})`);
  }
  const order =
    sort === 'dueOn:asc' ? 'r.due_on ASC NULLS LAST, r.created_at DESC, r.id' : sort === 'createdAt:desc' ? 'r.created_at DESC, r.id' : 'r.last_message_at DESC, r.id';
  const where = parts.join(' AND ');
  const from = 'FROM client_requests r JOIN companies c ON c.id = r.company_id';
  const total = await client.query<{ n: number }>(`SELECT count(*)::int AS n ${from} WHERE ${where}`, p.values);
  const limit = p.add(pageSize);
  const offset = p.add((page - 1) * pageSize);
  const { rows } = await client.query<PracticeRequestDbRow>(
    `SELECT r.id, r.company_id, c.name AS company_name, r.seq, r.kind, r.status, r.waiting_on, r.raised_side, r.ca_firm_id, r.title, r.priority,
            r.due_on::text AS due_on,
            (r.status = 'open' AND r.due_on IS NOT NULL AND r.due_on < ${TODAY_IST}) AS overdue,
            r.period_label, r.link_type, r.link_id, r.linked_summary, r.last_message_at,
            r.shared_message_count,
            r.file_count, r.version, r.created_by, r.created_at
       ${from} WHERE ${where} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`,
    p.values,
  );
  return { rows, total: total.rows[0]!.n };
}

export async function summary(
  client: PoolClient,
  s: PracticeScope,
): Promise<{ waitingOnPractice: number; waitingOnClient: number; overdue: number; resolvedLast7: number }> {
  const p = new Params();
  const where = visibility(p, s).join(' AND ');
  const { rows } = await client.query<{ practice: number; client: number; overdue: number; resolved: number }>(
    `SELECT
       count(*) FILTER (WHERE r.status = 'open' AND r.waiting_on = 'practice')::int AS practice,
       count(*) FILTER (WHERE r.status = 'open' AND r.waiting_on = 'client')::int AS client,
       count(*) FILTER (WHERE r.status = 'open' AND r.due_on IS NOT NULL AND r.due_on < ${TODAY_IST})::int AS overdue,
       count(*) FILTER (WHERE r.status = 'resolved' AND r.resolved_at >= now() - interval '7 days')::int AS resolved
     FROM client_requests r WHERE ${where}`,
    p.values,
  );
  const r = rows[0]!;
  return { waitingOnPractice: r.practice, waitingOnClient: r.client, overdue: r.overdue, resolvedLast7: r.resolved };
}

export async function clients(
  client: PoolClient,
  s: PracticeScope,
  limit: number,
): Promise<{ companyId: string; name: string; waitingOnPractice: number; waitingOnClient: number }[]> {
  const p = new Params();
  const where = [...visibility(p, s), `r.status = 'open'`].join(' AND ');
  const lim = p.add(limit);
  const { rows } = await client.query<{ company_id: string; name: string; practice: number; client: number }>(
    `SELECT r.company_id, c.name,
            count(*) FILTER (WHERE r.waiting_on = 'practice')::int AS practice,
            count(*) FILTER (WHERE r.waiting_on = 'client')::int AS client
       FROM client_requests r JOIN companies c ON c.id = r.company_id
      WHERE ${where}
      GROUP BY r.company_id, c.name
      ORDER BY c.name, r.company_id
      LIMIT ${lim}`,
    p.values,
  );
  return rows.map((r) => ({ companyId: r.company_id, name: r.name, waitingOnPractice: r.practice, waitingOnClient: r.client }));
}

/** Every client with an open request: how many are open, how many are past their date, and the latest activity. Not cut short. */
export async function countsByClient(client: PoolClient, s: PracticeScope): Promise<{ companyId: string; open: number; overdue: number; lastActivityAt: string }[]> {
  const p = new Params();
  const where = [...visibility(p, s), `r.status = 'open'`].join(' AND ');
  const { rows } = await client.query<{ company_id: string; open: number; overdue: number; last_activity: Date }>(
    `SELECT r.company_id, count(*)::int AS open,
            count(*) FILTER (WHERE r.due_on < ${TODAY_IST})::int AS overdue,
            max(r.last_message_at) AS last_activity
       FROM client_requests r WHERE ${where} GROUP BY r.company_id`,
    p.values,
  );
  return rows.map((r) => ({ companyId: r.company_id, open: r.open, overdue: r.overdue, lastActivityAt: r.last_activity.toISOString() }));
}
