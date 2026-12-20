import type { PoolClient } from 'pg';

import type { AuditEvent } from '../../common/audit-contract.js';

/**
 * Data access for the audit trail. Insert and read only — there is deliberately
 * no update or delete function here, and the database rejects both anyway
 * (migration 0001: BEGIN UPDATE/DELETE triggers plus revoked grants).
 */

export interface AuditRow {
  id: string;
  occurredAt: Date;
  actorUserId: string | null;
  actorIp: string | null;
  requestId: string | null;
  scopeType: string;
  scopeId: string | null;
  companyId: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  summary: Record<string, unknown> | null;
}

interface RawAuditRow {
  id: string;
  occurred_at: Date;
  actor_user_id: string | null;
  actor_ip: string | null;
  request_id: string | null;
  scope_type: string;
  scope_id: string | null;
  company_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  summary: Record<string, unknown> | null;
}

function toRow(raw: RawAuditRow): AuditRow {
  return {
    id: String(raw.id),
    occurredAt: raw.occurred_at,
    actorUserId: raw.actor_user_id,
    actorIp: raw.actor_ip,
    requestId: raw.request_id,
    scopeType: raw.scope_type,
    scopeId: raw.scope_id,
    companyId: raw.company_id,
    action: raw.action,
    entityType: raw.entity_type,
    entityId: raw.entity_id,
    summary: raw.summary,
  };
}

export interface InsertAuditInput extends AuditEvent {
  actorUserId?: string | undefined;
  actorIp?: string | undefined;
  requestId?: string | undefined;
}

export async function insertAudit(client: PoolClient, input: InsertAuditInput): Promise<void> {
  await client.query(
    `insert into audit_log
       (actor_user_id, actor_ip, request_id, scope_type, scope_id, company_id,
        action, entity_type, entity_id, summary)
     values ($1, $2, $3, $4::scope_type, $5, $6, $7, $8, $9, $10::jsonb)`,
    [
      input.actorUserId ?? null,
      input.actorIp ?? null,
      input.requestId ?? null,
      input.scopeType,
      input.scopeId ?? null,
      input.companyId ?? null,
      input.action,
      input.entityType ?? null,
      input.entityId ?? null,
      input.summary ? JSON.stringify(input.summary) : null,
    ],
  );
}

export interface AuditFilter {
  /** Asia/Kolkata calendar days, inclusive (T-4701 D3). */
  fromDate?: string | undefined;
  toDate?: string | undefined;
  /** Legacy ISO-datetime bounds. */
  from?: string | undefined;
  to?: string | undefined;
  action?: string | undefined;
  actionPrefix?: string | undefined;
  actorUserId?: string | undefined;
  entityType?: string | undefined;
  entityId?: string | undefined;
  requestId?: string | undefined;
  /** Only ever set by the service in platform scope. */
  companyId?: string | undefined;
  scopeType?: string | undefined;
}

export interface AuditPage extends AuditFilter {
  limit: number;
  offset: number;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function buildWhere(filter: AuditFilter): { where: string; params: unknown[] } {
  const conditions: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, value: unknown): void => {
    params.push(value);
    conditions.push(sql.replaceAll('?', `$${params.length}`));
  };

  if (filter.fromDate) add("occurred_at >= (?::date)::timestamp at time zone 'Asia/Kolkata'", filter.fromDate);
  if (filter.toDate) add("occurred_at < ((?::date) + 1)::timestamp at time zone 'Asia/Kolkata'", filter.toDate);
  if (filter.from) add('occurred_at >= ?', filter.from);
  if (filter.to) add('occurred_at <= ?', filter.to);
  if (filter.action) add('action = ?', filter.action);
  else if (filter.actionPrefix) add("action like ? escape '\\'", `${escapeLike(filter.actionPrefix)}%`);
  if (filter.actorUserId) add('actor_user_id = ?', filter.actorUserId);
  if (filter.entityType) add('entity_type = ?', filter.entityType);
  if (filter.entityId) add('entity_id = ?', filter.entityId);
  if (filter.requestId) add('request_id = ?', filter.requestId);
  if (filter.companyId) add('company_id = ?', filter.companyId);
  if (filter.scopeType) add('scope_type = ?::scope_type', filter.scopeType);

  return { where: conditions.length > 0 ? `where ${conditions.join(' and ')}` : '', params };
}

/**
 * Reads are constrained by RLS as well as by these filters: the policies on `audit_log` only expose rows for the
 * company named in the session variables, the caller's own partner / CA-firm scope rows (T-4701 D1), or every row
 * in platform scope. The filters narrow; they do not authorise.
 */
export async function listAudit(client: PoolClient, filter: AuditPage): Promise<{ rows: AuditRow[]; total: number }> {
  const { where, params } = buildWhere(filter);

  const totalResult = await client.query<{ count: string }>(`select count(*)::text as count from audit_log ${where}`, params);
  const rowsResult = await client.query<RawAuditRow>(
    `select * from audit_log ${where} order by occurred_at desc, id desc limit $${params.length + 1} offset $${params.length + 2}`,
    [...params, filter.limit, filter.offset],
  );

  return { rows: rowsResult.rows.map(toRow), total: Number(totalResult.rows[0]?.count ?? '0') };
}

/** One entry, if the caller's RLS lets them see it. `id` is digits only (validated at the boundary). */
export async function findAuditById(client: PoolClient, id: string): Promise<AuditRow | null> {
  const { rows } = await client.query<RawAuditRow>('select * from audit_log where id = $1::bigint', [id]);
  return rows[0] ? toRow(rows[0]) : null;
}

/** Other visible rows carrying the same request id. */
export async function countSameRequest(client: PoolClient, requestId: string, exceptId: string): Promise<number> {
  const { rows } = await client.query<{ count: string }>(
    'select count(*)::text as count from audit_log where request_id = $1 and id <> $2::bigint',
    [requestId, exceptId],
  );
  return Number(rows[0]?.count ?? '0');
}

const FACET_CAP = 300;

export interface AuditFacetValues {
  actions: string[];
  entityTypes: string[];
  actorIds: string[];
  scopeTypes: string[];
}

/** Distinct values among visible rows in the window, each capped at 300 and sorted. */
export async function facetValues(client: PoolClient, window: { fromDate: string; toDate: string }): Promise<AuditFacetValues> {
  const { where, params } = buildWhere(window);
  const distinct = async (column: string, extra: string): Promise<string[]> => {
    const clause = where ? `${where} and ${column} is not null` : `where ${column} is not null`;
    const { rows } = await client.query<{ v: string }>(
      `select distinct ${column}::text as v from audit_log ${clause} ${extra} order by v limit ${FACET_CAP}`,
      params,
    );
    return rows.map((r) => r.v);
  };
  const [actions, entityTypes, actorIds, scopeTypes] = await Promise.all([
    distinct('action', ''),
    distinct('entity_type', ''),
    distinct('actor_user_id', ''),
    distinct('scope_type', ''),
  ]);
  return { actions, entityTypes, actorIds, scopeTypes };
}

/** T-4702: count of rows matching a filter (export cap check). RLS still applies. */
export async function countAudit(client: PoolClient, filter: AuditFilter): Promise<number> {
  const { where, params } = buildWhere(filter);
  const result = await client.query<{ count: string }>(`select count(*)::text as count from audit_log ${where}`, params);
  return Number(result.rows[0]?.count ?? '0');
}

/** T-4702: one page of rows in the list's order (newest first), for the export loop. */
export async function fetchAuditPage(client: PoolClient, filter: AuditPage): Promise<AuditRow[]> {
  const { where, params } = buildWhere(filter);
  const result = await client.query<RawAuditRow>(
    `select * from audit_log ${where} order by occurred_at desc, id desc limit $${params.length + 1} offset $${params.length + 2}`,
    [...params, filter.limit, filter.offset],
  );
  return result.rows.map(toRow);
}
