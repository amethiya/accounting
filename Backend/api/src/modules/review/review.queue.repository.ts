import type { PoolClient } from 'pg';

import { ITEM_COLUMNS, levelIsMine, toItem, type ItemDbRow } from './review.repository.js';
import type { Approver, ReviewItemRow } from './review.types.js';
import { escapeLike } from '../../lib/sql.js';

/**
 * T-1101 — the practice queue's SQL; no business rules (HANDOFF §3.1). Every
 * statement is scoped by `ca_firm_id = $firm` on top of the `ca_firm` RLS
 * branch of review_items (T-1001), which also limits reads to actively engaged
 * clients. Reads join `companies` and `users` for display (T-1101 D5) and read
 * `ca_firm_client_staff` for the staff rule; nothing here writes except the
 * firm SLA setting. Values are always bound parameters; the only text spliced
 * into SQL is a column name or a state taken from a closed set.
 */

export type QueueSortColumn = 'submitted_at' | 'document_date' | 'amount' | 'state_changed_at';
export type QueueTab = 'submitted' | 'returned' | 'decided';

const SORT_CAST: Record<QueueSortColumn, string> = {
  submitted_at: 'timestamptz',
  document_date: 'date',
  amount: 'numeric',
  state_changed_at: 'timestamptz',
};

export interface QueueScope {
  firmId: string;
  userId: string;
  /** False = firm-wide reach; true = only the clients the user is assigned to. */
  staffOnly: boolean;
  /** Modules whose `.view` the caller holds (D2); empty = nothing visible. */
  viewModules: string[];
  companyIds?: string[] | undefined;
  documentTypes?: string[] | undefined;
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
  amountMin?: string | undefined;
  amountMax?: string | undefined;
  clean?: boolean | undefined;
  overSla?: boolean | undefined;
  search?: string | undefined;
}

class Params {
  readonly values: unknown[] = [];
  add(value: unknown): string {
    this.values.push(value);
    return `$${this.values.length}`;
  }
}

/** The `sla` CTE every statement starts with: the firm's threshold, 48 when it has no row. */
const SLA_CTE = (firm: string): string => `sla AS (SELECT COALESCE((SELECT sla_hours FROM review_firm_settings WHERE ca_firm_id = ${firm}), 48)::int AS h)`;

/** Visibility (firm, staff rule, module filter) and the user filters, as AND-ed clauses over `review_items`. */
function scopeClauses(p: Params, firm: string, f: QueueScope): string[] {
  const c: string[] = [`review_items.ca_firm_id = ${firm}`, `review_items.module = ANY(${p.add(f.viewModules)}::text[])`];
  if (f.staffOnly) {
    c.push(
      `review_items.company_id IN (SELECT s.company_id FROM ca_firm_client_staff s WHERE s.user_id = ${p.add(f.userId)}::uuid AND s.ca_firm_id = ${firm})`,
    );
  }
  if (f.companyIds?.length) c.push(`review_items.company_id = ANY(${p.add(f.companyIds)}::uuid[])`);
  if (f.documentTypes?.length) c.push(`review_items.document_type = ANY(${p.add(f.documentTypes)}::text[])`);
  if (f.dateFrom) c.push(`review_items.document_date >= ${p.add(f.dateFrom)}::date`);
  if (f.dateTo) c.push(`review_items.document_date <= ${p.add(f.dateTo)}::date`);
  if (f.amountMin) c.push(`review_items.amount >= ${p.add(f.amountMin)}::numeric`);
  if (f.amountMax) c.push(`review_items.amount <= ${p.add(f.amountMax)}::numeric`);
  if (f.clean) c.push(`review_items.warning_codes = '{}'::text[]`);
  if (f.overSla) c.push(`review_items.state = 'submitted' AND review_items.submitted_at < now() - make_interval(hours => sla.h)`);
  if (f.search) {
    const n = p.add(`%${escapeLike(f.search)}%`);
    c.push(`(review_items.description ILIKE ${n} OR review_items.document_number ILIKE ${n} OR review_items.counterparty_name ILIKE ${n})`);
  }
  return c;
}

const stateClause = (tab: QueueTab): string =>
  tab === 'submitted'
    ? `review_items.state = 'submitted'`
    : tab === 'returned'
      ? `review_items.state = 'returned'`
      : `review_items.state IN ('posted','approved') AND review_items.state_changed_at >= now() - interval '30 days'`;

export interface QueueRow {
  item: ReviewItemRow;
  sortValue: string;
  company: { id: string; name: string; gstin: string | null };
  submitterName: string;
  ageHours: number;
  overSla: boolean;
  canApprove: boolean;
}

interface QueueDbRow extends ItemDbRow {
  sort_value: string;
  company_name: string;
  company_gstin: string | null;
  submitter_name: string | null;
  age_hours: number;
  over_sla: boolean;
  can_approve: boolean;
}

/** ONE statement per page (D5): the page is cut from `review_items` first, then joined for display. */
export async function listQueue(
  client: PoolClient,
  scope: QueueScope,
  tab: QueueTab,
  sort: { column: QueueSortColumn; dir: 'asc' | 'desc' },
  after: { value: string; id: string } | null,
  approveModules: string[],
  approver: Approver,
  limit: number,
): Promise<QueueRow[]> {
  const p = new Params();
  const firm = p.add(scope.firmId);
  const me = p.add(scope.userId);
  const clauses = [stateClause(tab), ...scopeClauses(p, firm, scope)];
  const dir = sort.dir === 'asc' ? 'ASC' : 'DESC';
  const col = `review_items.${sort.column}`;
  if (after) {
    clauses.push(`(${col}, review_items.id) ${sort.dir === 'asc' ? '>' : '<'} (${p.add(after.value)}::${SORT_CAST[sort.column]}, ${p.add(after.id)}::uuid)`);
  }
  const approve = p.add(approveModules);
  const owner = p.add(approver.isOwner);
  const roles = p.add(approver.roleIds);
  const lim = p.add(limit);
  const { rows } = await client.query<QueueDbRow>(
    `WITH ${SLA_CTE(firm)},
     page AS (
       SELECT ${ITEM_COLUMNS}, ${col} AS sort_key, ${col}::text AS sort_value
         FROM review_items, sla
        WHERE ${clauses.join(' AND ')}
        ORDER BY ${col} ${dir}, review_items.id ${dir}
        LIMIT ${lim}
     )
     SELECT page.*, c.name AS company_name, c.gstin AS company_gstin, u.full_name AS submitter_name,
            GREATEST(0, floor(extract(epoch FROM (now() - page.submitted_at)) / 3600))::int AS age_hours,
            (page.state = 'submitted' AND page.submitted_at < now() - make_interval(hours => (SELECT h FROM sla))) AS over_sla,
            (page.state = 'submitted' AND page.module = ANY(${approve}::text[]) AND page.submitted_by <> ${me}::uuid AND page.created_by <> ${me}::uuid
             AND ${levelIsMine('page', owner, roles, me)}) AS can_approve
       FROM page
       JOIN companies c ON c.id = page.company_id
       LEFT JOIN users u ON u.id = page.submitted_by
      ORDER BY page.sort_key ${dir}, page.id ${dir}`,
    p.values,
  );
  return rows.map((r) => ({
    item: toItem(r),
    sortValue: r.sort_value,
    company: { id: r.company_id, name: r.company_name, gstin: r.company_gstin },
    submitterName: r.submitter_name ?? '',
    ageHours: r.age_hours,
    overSla: r.over_sla,
    canApprove: r.can_approve,
  }));
}

export interface SummaryRow {
  submittedCount: number;
  submittedTotal: string;
  overSla: number;
  clean: number;
  oldestSubmittedAt: string | null;
  returnedCount: number;
  byType: { documentType: string; count: number }[];
  slaHours: number;
}

/** ONE aggregate statement (D7) over the same visibility predicate, submitted + returned only. */
export async function summarise(client: PoolClient, scope: QueueScope): Promise<SummaryRow> {
  const p = new Params();
  const firm = p.add(scope.firmId);
  const clauses = [`review_items.state IN ('submitted','returned')`, ...scopeClauses(p, firm, scope)];
  const { rows } = await client.query<{
    s_count: string;
    s_total: string;
    s_over: string;
    s_clean: string;
    s_oldest: Date | null;
    r_count: string;
    by_type: { documentType: string; count: number }[];
    sla_hours: number;
  }>(
    `WITH ${SLA_CTE(firm)},
     base AS (
       SELECT review_items.state, review_items.document_type, review_items.amount, review_items.submitted_at, review_items.warning_codes
         FROM review_items, sla
        WHERE ${clauses.join(' AND ')}
     ),
     typed AS (SELECT document_type, count(*)::int AS n FROM base WHERE state = 'submitted' GROUP BY document_type)
     SELECT count(*) FILTER (WHERE state = 'submitted')::text AS s_count,
            COALESCE(sum(amount) FILTER (WHERE state = 'submitted'), 0)::text AS s_total,
            count(*) FILTER (WHERE state = 'submitted' AND submitted_at < now() - make_interval(hours => (SELECT h FROM sla)))::text AS s_over,
            count(*) FILTER (WHERE state = 'submitted' AND warning_codes = '{}'::text[])::text AS s_clean,
            min(submitted_at) FILTER (WHERE state = 'submitted') AS s_oldest,
            count(*) FILTER (WHERE state = 'returned')::text AS r_count,
            (SELECT COALESCE(jsonb_agg(jsonb_build_object('documentType', document_type, 'count', n) ORDER BY document_type), '[]'::jsonb) FROM typed) AS by_type,
            (SELECT h FROM sla) AS sla_hours
       FROM base`,
    p.values,
  );
  const r = rows[0]!;
  return {
    submittedCount: Number(r.s_count),
    submittedTotal: r.s_total,
    overSla: Number(r.s_over),
    clean: Number(r.s_clean),
    oldestSubmittedAt: r.s_oldest ? r.s_oldest.toISOString() : null,
    returnedCount: Number(r.r_count),
    byType: r.by_type,
    slaHours: r.sla_hours,
  };
}

export interface AgeingClientRow {
  companyId: string;
  submitted: number;
  overSla: number;
  oldestSubmittedAt: string | null;
  lastSubmittedAt: string | null;
  lt24h: number;
  h24to72: number;
  d3to7: number;
  gt7d: number;
}

/** T-2703 - submitted items grouped per client, with absolute age buckets, over the same visibility predicate as `summarise`. */
export async function ageingByClient(client: PoolClient, scope: QueueScope): Promise<AgeingClientRow[]> {
  const p = new Params();
  const firm = p.add(scope.firmId);
  const clauses = [`review_items.state = 'submitted'`, ...scopeClauses(p, firm, scope)];
  const { rows } = await client.query<{
    company_id: string;
    submitted: number;
    over_sla: number;
    oldest: Date | null;
    latest: Date | null;
    lt24h: number;
    h24to72: number;
    d3to7: number;
    gt7d: number;
  }>(
    `WITH ${SLA_CTE(firm)}
     SELECT review_items.company_id,
            count(*)::int AS submitted,
            count(*) FILTER (WHERE review_items.submitted_at < now() - make_interval(hours => (SELECT h FROM sla)))::int AS over_sla,
            min(review_items.submitted_at) AS oldest,
            max(review_items.submitted_at) AS latest,
            count(*) FILTER (WHERE review_items.submitted_at >= now() - interval '24 hours')::int AS lt24h,
            count(*) FILTER (WHERE review_items.submitted_at < now() - interval '24 hours' AND review_items.submitted_at >= now() - interval '72 hours')::int AS h24to72,
            count(*) FILTER (WHERE review_items.submitted_at < now() - interval '72 hours' AND review_items.submitted_at >= now() - interval '7 days')::int AS d3to7,
            count(*) FILTER (WHERE review_items.submitted_at < now() - interval '7 days')::int AS gt7d
       FROM review_items, sla
      WHERE ${clauses.join(' AND ')}
      GROUP BY review_items.company_id`,
    p.values,
  );
  return rows.map((r) => ({
    companyId: r.company_id,
    submitted: r.submitted,
    overSla: r.over_sla,
    oldestSubmittedAt: r.oldest ? r.oldest.toISOString() : null,
    lastSubmittedAt: r.latest ? r.latest.toISOString() : null,
    lt24h: r.lt24h,
    h24to72: r.h24to72,
    d3to7: r.d3to7,
    gt7d: r.gt7d,
  }));
}

/** T-2731: documents a reviewer approved per month (India time) since `from`, under the same visibility predicate as `summarise`. */
export async function approvedByMonth(client: PoolClient, scope: QueueScope, from: string): Promise<{ month: string; count: number }[]> {
  const p = new Params();
  const firm = p.add(scope.firmId);
  const clauses = [
    `review_items.state IN ('approved', 'posted', 'voided')`,
    `review_items.decided_at >= ${p.add(from)}::date::timestamp AT TIME ZONE 'Asia/Kolkata'`,
    ...scopeClauses(p, firm, scope),
  ];
  const { rows } = await client.query<{ month: string; count: number }>(
    `SELECT to_char(review_items.decided_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS month, count(*)::int AS count
       FROM review_items WHERE ${clauses.join(' AND ')} GROUP BY 1`,
    p.values,
  );
  return rows;
}

/** T-2731: the clients that sent the most documents since `from`, under the same visibility predicate. */
export async function submittedByClient(client: PoolClient, scope: QueueScope, from: string, limit: number): Promise<{ id: string; name: string; count: number }[]> {
  const p = new Params();
  const firm = p.add(scope.firmId);
  const clauses = [`review_items.submitted_at >= ${p.add(from)}::date::timestamp AT TIME ZONE 'Asia/Kolkata'`, ...scopeClauses(p, firm, scope)];
  const { rows } = await client.query<{ id: string; name: string; count: number }>(
    `SELECT c.id, c.name, count(*)::int AS count
       FROM review_items JOIN companies c ON c.id = review_items.company_id
      WHERE ${clauses.join(' AND ')} GROUP BY c.id, c.name ORDER BY count(*) DESC, c.name, c.id LIMIT ${p.add(limit)}`,
    p.values,
  );
  return rows;
}

export interface ClientFacetFilter {
  firmId: string;
  userId: string;
  staffOnly: boolean;
  viewModules: string[];
  search?: string | undefined;
  withPending: boolean;
}

export interface ClientFacetRow {
  company: { id: string; name: string; gstin: string | null };
  submittedCount: number;
  oldestSubmittedAt: string | null;
  /** Sort key (name) for the cursor. */
  name: string;
}

/**
 * D8 — reachable, actively engaged companies keyset-paged by (name, id). The per-client count is a LATERAL
 * over the company-state index for the rows of the page only, never a group-by over every item.
 */
export async function listClients(
  client: PoolClient,
  f: ClientFacetFilter,
  after: { name: string; id: string } | null,
  limit: number,
): Promise<ClientFacetRow[]> {
  const p = new Params();
  const firm = p.add(f.firmId);
  const clauses: string[] = [];
  if (f.staffOnly) {
    clauses.push(`c.id IN (SELECT s.company_id FROM ca_firm_client_staff s WHERE s.user_id = ${p.add(f.userId)}::uuid AND s.ca_firm_id = ${firm})`);
  }
  if (f.search) {
    const n = p.add(`%${escapeLike(f.search)}%`);
    clauses.push(`(c.name ILIKE ${n} OR c.gstin ILIKE ${n})`);
  }
  if (after) clauses.push(`(c.name, c.id) > (${p.add(after.name)}::text, ${p.add(after.id)}::uuid)`);
  if (f.withPending) clauses.push('p.cnt > 0');
  const views = p.add(f.viewModules);
  const lim = p.add(limit);
  const { rows } = await client.query<{ id: string; name: string; gstin: string | null; cnt: number; oldest: Date | null }>(
    `SELECT c.id, c.name, c.gstin, p.cnt, p.oldest
       FROM companies c
       JOIN ca_firm_clients e ON e.company_id = c.id AND e.ca_firm_id = ${firm} AND e.status = 'active'
      CROSS JOIN LATERAL (
        SELECT count(*)::int AS cnt, min(ri.submitted_at) AS oldest
          FROM review_items ri
         WHERE ri.company_id = c.id AND ri.ca_firm_id = ${firm} AND ri.state = 'submitted' AND ri.module = ANY(${views}::text[])
      ) p
      ${clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''}
      ORDER BY c.name, c.id
      LIMIT ${lim}`,
    p.values,
  );
  return rows.map((r) => ({
    company: { id: r.id, name: r.name, gstin: r.gstin },
    submittedCount: r.cnt,
    oldestSubmittedAt: r.oldest ? r.oldest.toISOString() : null,
    name: r.name,
  }));
}

// ------------------------------------------------------------ firm SLA setting

export interface FirmSettingsRow {
  caFirmId: string;
  version: number;
  slaHours: number;
  updatedAt: string;
  updatedBy: string | null;
  updatedByName: string | null;
}

interface FirmSettingsDbRow {
  ca_firm_id: string;
  version: number;
  sla_hours: number;
  updated_at: Date;
  updated_by: string | null;
  updated_by_name: string | null;
}

const toSettings = (r: FirmSettingsDbRow): FirmSettingsRow => ({
  caFirmId: r.ca_firm_id,
  version: r.version,
  slaHours: r.sla_hours,
  updatedAt: r.updated_at.toISOString(),
  updatedBy: r.updated_by,
  updatedByName: r.updated_by_name,
});

const SETTINGS_SELECT = `SELECT s.ca_firm_id, s.version, s.sla_hours::int AS sla_hours, s.updated_at, s.updated_by, u.full_name AS updated_by_name
  FROM review_firm_settings s LEFT JOIN users u ON u.id = s.updated_by`;

export async function findFirmSettings(client: PoolClient, firmId: string): Promise<FirmSettingsRow | null> {
  const { rows } = await client.query<FirmSettingsDbRow>(`${SETTINGS_SELECT} WHERE s.ca_firm_id = $1`, [firmId]);
  return rows[0] ? toSettings(rows[0]) : null;
}

/** First write for a firm: false when another request created the row first. */
export async function insertFirmSettings(client: PoolClient, firmId: string, slaHours: number, userId: string): Promise<boolean> {
  const { rowCount } = await client.query(
    `INSERT INTO review_firm_settings (ca_firm_id, version, sla_hours, updated_by) VALUES ($1, 1, $2, $3) ON CONFLICT (ca_firm_id) DO NOTHING`,
    [firmId, slaHours, userId],
  );
  return (rowCount ?? 0) === 1;
}

/** Optimistic update: false when the stored version is not `expectedVersion`. */
export async function updateFirmSettings(client: PoolClient, firmId: string, expectedVersion: number, slaHours: number, userId: string): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE review_firm_settings SET sla_hours = $3, version = version + 1, updated_at = now(), updated_by = $4
      WHERE ca_firm_id = $1 AND version = $2`,
    [firmId, expectedVersion, slaHours, userId],
  );
  return (rowCount ?? 0) === 1;
}
