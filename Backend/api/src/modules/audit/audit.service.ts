import type {
  AuditActor as AuditActorView,
  AuditDetailResponse,
  AuditEntryView,
  AuditFacetsQuery,
  AuditFacetsResponse,
  AuditFilters,
  AuditListQuery,
  AuditListResponse,
} from '@books/shared';
import type { PoolClient } from 'pg';

import { diffOf } from './audit.diff.js';
import * as repo from './audit.repository.js';
import { visibleSummary } from './audit.visibility.js';
import type { AuditEvent, AuditWriter } from '../../common/audit-contract.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { sidePool } from '../../db/client.js';
import { getUserBasics } from '../auth/auth.service.js';
import { getCompanyNames } from '../tenancy/tenancy.service.js';


/**
 * The audit writer every other module depends on (HANDOFF §9.3).
 *
 * Import path: `modules/audit/audit.service.js`, exported as `auditWriter`.
 * Other modules depend on the `AuditWriter` interface from
 * `common/audit-contract.js` and receive this implementation, rather than
 * reaching into this module's repository (HANDOFF §3.1, §9.12).
 *
 * Two ways in:
 *   - `recordOn(client, ...)` writes inside the caller's request transaction,
 *     so the entry commits or rolls back with whatever it describes.
 *   - `record(...)` checks out its own connection, for events that happen
 *     outside a request transaction (a login, where no company scope exists
 *     yet, or a background job).
 */

/** Keys that must never reach an audit entry, at any depth. */
const FORBIDDEN_KEYS = new Set([
  'password',
  'passwordhash',
  'password_hash',
  'newpassword',
  'currentpassword',
  'token',
  'accesstoken',
  'refreshtoken',
  'refresh_token',
  'refreshtokenhash',
  'secret',
  'mfasecret',
  'mfa_secret',
  'totp',
  'code',
  'recoverycode',
  'recovery_code',
  'authorization',
  'cookie',
]);

/**
 * Strips anything secret before it is written. The convention is that callers
 * do not put secrets in `summary`; this exists because a convention is not a
 * guarantee, and an audit row can never be edited afterwards to remove one.
 */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 6 || value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redact(item, depth + 1));
  }
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    result[key] = FORBIDDEN_KEYS.has(key.toLowerCase()) ? '[redacted]' : redact(item, depth + 1);
  }
  return result;
}

export interface AuditActor {
  userId?: string | undefined;
  ip?: string | undefined;
  requestId?: string | undefined;
}

function toInsert(event: AuditEvent, actor?: AuditActor): repo.InsertAuditInput {
  // Built by conditionally spreading each optional field in, rather than
  // always assigning the key with a possibly-`undefined` value: every one of
  // these fields is declared as plain-optional (`key?: T`, no explicit
  // `| undefined`) on AuditEvent/InsertAuditInput, and `exactOptionalPropertyTypes`
  // treats "present with value undefined" as a different, disallowed shape
  // from "key omitted".
  return {
    action: event.action,
    scopeType: event.scopeType,
    ...(event.scopeId !== undefined ? { scopeId: event.scopeId } : {}),
    ...(event.companyId !== undefined ? { companyId: event.companyId } : {}),
    ...(event.entityType !== undefined ? { entityType: event.entityType } : {}),
    ...(event.entityId !== undefined ? { entityId: event.entityId } : {}),
    ...(event.summary ? { summary: redact(event.summary) as Record<string, unknown> } : {}),
    ...(actor?.userId !== undefined ? { actorUserId: actor.userId } : {}),
    ...(actor?.ip !== undefined ? { actorIp: actor.ip } : {}),
    ...(actor?.requestId !== undefined ? { requestId: actor.requestId } : {}),
  };
}

/** Write inside an existing request transaction. Preferred where one exists. */
export async function recordOn(
  client: PoolClient,
  event: AuditEvent,
  actor?: AuditActor,
): Promise<void> {
  await repo.insertAudit(client, toInsert(event, actor));
}

/**
 * See `AuditWriter.recordOnAcrossScopes`. Reads the request's scope type,
 * widens it to platform for the INSERT only, and restores it, all inside the
 * request transaction (`is_local`), so a failure rolls back with everything else.
 */
export async function recordOnAcrossScopes(client: PoolClient, event: AuditEvent, actor?: AuditActor): Promise<void> {
  const { rows } = await client.query<{ scope_type: string }>("select coalesce(current_setting('app.scope_type', true), '') as scope_type");
  const previous = rows[0]?.scope_type ?? '';
  await client.query("select set_config('app.scope_type', 'platform', true)");
  try {
    await repo.insertAudit(client, toInsert(event, actor));
  } catch (err) {
    // The transaction is aborted and will roll back, which discards the widened scope; do not mask the real error.
    await client.query("select set_config('app.scope_type', $1, true)", [previous]).catch(() => undefined);
    throw err;
  }
  await client.query("select set_config('app.scope_type', $1, true)", [previous]);
}

export const auditWriter: AuditWriter = {
  recordOn,
  recordOnAcrossScopes,
  // B10 fix: this used to call `set_config(..., false)` — session-scoped, not
  // transaction-local — on a client borrowed from the shared `pool`
  // (db/client.ts), the same pool drizzle's `db` and tenancy.plugin.ts use.
  // The reset afterwards was `.catch(() => undefined)`; if it ever failed,
  // the connection went back to the pool still carrying
  // `app.scope_type='platform'`, silently granting platform-scope access to
  // whatever request happened to reuse that connection next — including B2's
  // and B3's fixes above, which rely on the connection they get NOT already
  // being platform-scoped. Wrapping in an explicit transaction and using
  // `set_config(..., true)` (`is_local`) ties the value to the transaction's
  // lifetime the same way `runAsUser` (auth.repository.ts) and
  // `tenancy.plugin.ts` already do on this same pool: Postgres itself
  // discards it at COMMIT/ROLLBACK, so a failed reset can no longer leak
  // anything.
  async record(event, actor) {
    const client = await sidePool.connect();
    try {
      await client.query('BEGIN');
      // Platform scope so the RLS insert policy accepts an entry that may not
      // belong to any company — a failed login has no company yet.
      await client.query("select set_config('app.scope_type', 'platform', true)");
      if (actor?.userId) {
        await client.query('select set_config($1, $2, true)', ['app.user_id', actor.userId]);
      }
      await repo.insertAudit(client, toInsert(event, actor));
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  },
};

// ------------------------------------------------------------------ reads (T-4701)

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Today's calendar date in Asia/Kolkata, shifted back `daysAgo` days, as `YYYY-MM-DD`. */
function istDay(daysAgo = 0): string {
  return new Date(Date.now() + IST_OFFSET_MS - daysAgo * 86_400_000).toISOString().slice(0, 10);
}

export function assertDateOrder(fromDate: string | undefined, toDate: string | undefined): void {
  if (fromDate && toDate && fromDate > toDate) throw new AppError('REQUEST_VALIDATION_FAILED');
}

export async function actorsById(ids: Array<string | null>): Promise<Map<string, AuditActorView>> {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  const map = new Map<string, AuditActorView>();
  if (wanted.length === 0) return map;
  const basics = await getUserBasics(wanted);
  for (const u of basics) map.set(u.id, { id: u.id, name: u.fullName, email: u.email });
  return map;
}

function toView(
  row: repo.AuditRow,
  tenancy: TenancyContext,
  actors: Map<string, AuditActorView>,
  companyNames: Map<string, string>,
): AuditEntryView {
  const { summary, detailsHidden } = visibleSummary(row, tenancy);
  return {
    id: row.id,
    occurredAt: row.occurredAt.toISOString(),
    actorUserId: row.actorUserId,
    // A user that no longer resolves keeps the id with null names; null actor = system / job.
    actor: row.actorUserId === null ? null : (actors.get(row.actorUserId) ?? { id: row.actorUserId, name: null, email: null }),
    actorIp: row.actorIp,
    requestId: row.requestId,
    scopeType: row.scopeType,
    scopeId: row.scopeId,
    companyId: row.companyId,
    companyName: tenancy.scopeType === 'platform' && row.companyId ? (companyNames.get(row.companyId) ?? null) : null,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    summary,
    detailsHidden,
    hasDiff: diffOf(summary).length > 0,
  };
}

/** Filters that only a platform caller may use are dropped for everyone else (ignored, not an error). */
export function scopedFilter(query: AuditFilters, tenancy: TenancyContext): repo.AuditFilter {
  const platform = tenancy.scopeType === 'platform';
  return {
    fromDate: query.fromDate,
    toDate: query.toDate,
    from: query.from,
    to: query.to,
    action: query.action,
    actionPrefix: query.actionPrefix,
    actorUserId: query.actorUserId,
    entityType: query.entityType,
    entityId: query.entityId,
    requestId: query.requestId,
    companyId: platform ? query.companyId : undefined,
    scopeType: platform ? query.scopeType : undefined,
  };
}

export async function companyNamesFor(client: PoolClient, tenancy: TenancyContext, rows: repo.AuditRow[]): Promise<Map<string, string>> {
  if (tenancy.scopeType !== 'platform') return new Map();
  return getCompanyNames(client, rows.map((r) => r.companyId).filter((id): id is string => id !== null));
}

export async function listAudit(client: PoolClient, tenancy: TenancyContext, query: AuditListQuery): Promise<AuditListResponse> {
  assertDateOrder(query.fromDate, query.toDate);
  const { rows, total } = await repo.listAudit(client, {
    ...scopedFilter(query, tenancy),
    limit: query.pageSize,
    offset: (query.page - 1) * query.pageSize,
  });
  const [actors, companyNames] = await Promise.all([actorsById(rows.map((r) => r.actorUserId)), companyNamesFor(client, tenancy, rows)]);
  return {
    data: rows.map((row) => toView(row, tenancy, actors, companyNames)),
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

export async function getAuditEntry(client: PoolClient, tenancy: TenancyContext, id: string): Promise<AuditDetailResponse> {
  const row = await repo.findAuditById(client, id);
  if (!row) throw new AppError('AUDIT_ENTRY_NOT_FOUND');
  const [actors, companyNames, sameRequestCount] = await Promise.all([
    actorsById([row.actorUserId]),
    companyNamesFor(client, tenancy, [row]),
    row.requestId ? repo.countSameRequest(client, row.requestId, row.id) : Promise.resolve(0),
  ]);
  const entry = toView(row, tenancy, actors, companyNames);
  return { entry, diff: diffOf(entry.summary), sameRequestCount };
}

export async function getAuditFacets(client: PoolClient, tenancy: TenancyContext, query: AuditFacetsQuery): Promise<AuditFacetsResponse> {
  assertDateOrder(query.fromDate, query.toDate);
  const values = await repo.facetValues(client, { fromDate: query.fromDate ?? istDay(90), toDate: query.toDate ?? istDay(0) });
  const byId = await actorsById(values.actorIds);
  const actors = values.actorIds
    .map((id) => byId.get(id) ?? { id, name: null, email: null })
    .sort((a, b) => (a.name ?? a.email ?? a.id).localeCompare(b.name ?? b.email ?? b.id));
  return {
    actions: values.actions,
    entityTypes: values.entityTypes,
    actors,
    ...(tenancy.scopeType === 'platform' ? { scopeTypes: values.scopeTypes } : {}),
  };
}
