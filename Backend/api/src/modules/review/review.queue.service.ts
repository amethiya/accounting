import {
  QUEUE_DEFAULT_SLA_HOURS,
  REVIEW_DOCUMENT_TYPES,
  type FirmReviewSettingsView,
  type QueueClientsQuery,
  type QueueClientsResponse,
  type QueueListQuery,
  type QueueListResponse,
  type QueueSummaryQuery,
  type QueueSummaryView,
  type UpdateFirmReviewSettingsBody,
} from '@books/shared';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';

import { approverOf } from './review.approvals.service.js';
import * as repo from './review.queue.repository.js';
import { toView } from './review.service.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-1101 — the practice review queue (M41). Runs at firm scope only: the firm
 * id comes from the tenancy context (the verified `X-Scope`), never from the
 * URL or body (D1). Two layers: RLS limits reads to items routed to this firm
 * on actively engaged clients; this service adds the staff rule (a caller
 * without firm-wide reach sees only the clients they are assigned to) and the
 * per-module `.view` filter (D2). Read-only except the firm SLA setting.
 * Actions on an item are NOT here: they go to the company-scope routes (D10).
 */

export interface QueueCtx {
  client: PoolClient;
  userId: string;
  firmId: string;
  permissions: ReadonlySet<string>;
  ip?: string;
  requestId?: string;
}

export async function buildQueueCtx(input: {
  client: PoolClient;
  userId: string;
  tenancy: TenancyContext;
  ip?: string;
  requestId?: string;
}): Promise<QueueCtx> {
  const { tenancy } = input;
  if (tenancy.scopeType !== 'ca_firm' || !tenancy.scopeId || tenancy.caFirmId !== tenancy.scopeId) throw new AppError('TENANCY_SCOPE_REQUIRED');
  const keys = await rbacService.getEffectivePermissions(input.userId, 'ca_firm', tenancy.scopeId);
  return {
    client: input.client,
    userId: input.userId,
    firmId: tenancy.scopeId,
    permissions: new Set<string>(keys),
    ...(input.ip !== undefined ? { ip: input.ip } : {}),
    ...(input.requestId !== undefined ? { requestId: input.requestId } : {}),
  };
}

/** D2: the modules whose `<module>.<action>` the caller's firm role holds, over the reviewable document types. */
function modulesWith(ctx: QueueCtx, action: 'view' | 'approve'): string[] {
  const out = new Set<string>();
  for (const t of REVIEW_DOCUMENT_TYPES) {
    if (t.reviewable && ctx.permissions.has(`${t.module}.${action}`)) out.add(t.module);
  }
  return [...out];
}

/** D1: visibility = firm + module filter + (staff rule unless firm-wide reach). Fail-closed: no `company.view`, no queue. */
async function scopeOf(ctx: QueueCtx): Promise<Pick<repo.QueueScope, 'firmId' | 'userId' | 'staffOnly' | 'viewModules'>> {
  if (!ctx.permissions.has('company.view')) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'company.view' });
  const wide = await tenancyService.hasFirmWideReach(ctx.client, ctx.userId, ctx.firmId);
  return { firmId: ctx.firmId, userId: ctx.userId, staffOnly: !wide, viewModules: modulesWith(ctx, 'view') };
}

// ------------------------------------------------------------------- cursors

const cursorInvalid = (): AppError => new AppError('REVIEW_CURSOR_INVALID');

const hashOf = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

const cursorEnvelope = z.object({ sort: z.string(), values: z.tuple([z.string().min(1).max(200), z.string().uuid()]), filterHash: z.string().regex(/^[0-9a-f]{16}$/) });

function encodeCursor(sort: string, values: [string, string], filterHash: string): string {
  return Buffer.from(JSON.stringify({ sort, values, filterHash }), 'utf8').toString('base64url');
}

function decodeCursor(raw: string, sort: string, filterHash: string): [string, string] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  } catch {
    throw cursorInvalid();
  }
  const env = cursorEnvelope.safeParse(parsed);
  if (!env.success || env.data.sort !== sort || env.data.filterHash !== filterHash) throw cursorInvalid();
  return env.data.values;
}

/** The sort value is spliced into a typed cast, so it must be exactly the shape Postgres rendered. */
const SORT_VALUE_SHAPE: Record<repo.QueueSortColumn, RegExp> = {
  submitted_at: /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?[+-]\d{2}(:\d{2})?$/,
  state_changed_at: /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?[+-]\d{2}(:\d{2})?$/,
  document_date: /^\d{4}-\d{2}-\d{2}$/,
  amount: /^\d{1,16}(\.\d{1,2})?$/,
};

// ---------------------------------------------------------------------- sort

const SORT_COLUMNS: Record<string, repo.QueueSortColumn> = {
  submittedAt: 'submitted_at',
  documentDate: 'document_date',
  amount: 'amount',
  stateChangedAt: 'state_changed_at',
};

function parseSort(sort: string | undefined, tab: repo.QueueTab): { text: string; column: repo.QueueSortColumn; dir: 'asc' | 'desc' } {
  // Oldest first for the SLA queue; what came back or was just decided reads newest first.
  const text = sort ?? (tab === 'submitted' ? 'submittedAt:asc' : 'stateChangedAt:desc');
  const [field, dir] = text.split(':');
  const column = field ? SORT_COLUMNS[field] : undefined;
  if (!column || (dir !== 'asc' && dir !== 'desc')) {
    throw new AppError('REQUEST_SORT_FIELD_INVALID', { field: text, allowed: Object.keys(SORT_COLUMNS).join(', ') }, { fieldIssues: { sort: [{ code: 'OPTION_INVALID' }] } });
  }
  return { text, column, dir };
}

// -------------------------------------------------------------------- reads

type FilterInput = Omit<QueueSummaryQuery, never>;

const filtersOf = (q: FilterInput) => ({
  companyIds: q.companyId ? [...q.companyId].sort() : undefined,
  documentTypes: q.documentType ? [...q.documentType].sort() : undefined,
  dateFrom: q.dateFrom,
  dateTo: q.dateTo,
  amountMin: q.amountMin,
  amountMax: q.amountMax,
  clean: q.clean,
  overSla: q.overSla,
  search: q.search,
});

export async function listQueue(ctx: QueueCtx, q: QueueListQuery): Promise<QueueListResponse> {
  const sort = parseSort(q.sort, q.state);
  const filters = filtersOf(q);
  const filterHash = hashOf({ state: q.state, ...filters });
  const after = q.cursor ? decodeCursor(q.cursor, sort.text, filterHash) : null;
  if (after && !SORT_VALUE_SHAPE[sort.column].test(after[0])) throw cursorInvalid();

  const scope: repo.QueueScope = { ...(await scopeOf(ctx)), ...filters };
  const rows = await repo.listQueue(
    ctx.client,
    scope,
    q.state,
    sort,
    after ? { value: after[0], id: after[1] } : null,
    modulesWith(ctx, 'approve'),
    await approverOf(ctx.client, ctx.userId, { scopeType: 'ca_firm', scopeId: ctx.firmId }),
    q.limit + 1,
  );
  const page = rows.slice(0, q.limit);
  const last = page[page.length - 1];
  return {
    data: page.map((r) => ({
      ...toView(r.item),
      company: r.company,
      submittedBy: { kind: 'person' as const, id: r.item.submittedBy ?? r.item.createdBy, name: r.submitterName },
      ageHours: r.ageHours,
      overSla: r.overSla,
      canApprove: r.canApprove,
    })),
    nextCursor: rows.length > q.limit && last ? encodeCursor(sort.text, [last.sortValue, last.item.id], filterHash) : null,
    limit: q.limit,
  };
}

export async function getSummary(ctx: QueueCtx, q: QueueSummaryQuery): Promise<QueueSummaryView> {
  const scope: repo.QueueScope = { ...(await scopeOf(ctx)), ...filtersOf(q) };
  const s = await repo.summarise(ctx.client, scope);
  return {
    submitted: {
      count: s.submittedCount,
      totalAmount: s.submittedTotal,
      overSla: s.overSla,
      clean: s.clean,
      oldestSubmittedAt: s.oldestSubmittedAt,
    },
    returned: { count: s.returnedCount },
    byType: s.byType,
    slaHours: s.slaHours,
  };
}

export type QueueAgeBucket = 'lt24h' | 'h24to72' | 'd3to7' | 'gt7d';

/**
 * T-2703 (Q-DASH-09) - submitted items by absolute age (< 24 h, 24-72 h, > 72 h-7 d, > 7 d), in total and per client, under the
 * same reach as `getSummary`. `lastSubmittedAt` is additive to the ticket's shape (feeds the dashboard's last-activity).
 */
export async function queueAgeing(ctx: QueueCtx): Promise<{
  buckets: Record<QueueAgeBucket, number>;
  byClient: Array<{ companyId: string; submitted: number; overSla: number; oldestSubmittedAt: string | null; lastSubmittedAt: string | null }>;
}> {
  const rows = await repo.ageingByClient(ctx.client, { ...(await scopeOf(ctx)) });
  const buckets: Record<QueueAgeBucket, number> = { lt24h: 0, h24to72: 0, d3to7: 0, gt7d: 0 };
  for (const r of rows) {
    buckets.lt24h += r.lt24h;
    buckets.h24to72 += r.h24to72;
    buckets.d3to7 += r.d3to7;
    buckets.gt7d += r.gt7d;
  }
  return {
    buckets,
    byClient: rows.map((r) => ({ companyId: r.companyId, submitted: r.submitted, overSla: r.overSla, oldestSubmittedAt: r.oldestSubmittedAt, lastSubmittedAt: r.lastSubmittedAt })),
  };
}

/** T-2731: documents approved per month since `from`; a month without any is absent. */
export async function approvedByMonth(ctx: QueueCtx, from: string): Promise<Map<string, number>> {
  return new Map((await repo.approvedByMonth(ctx.client, await scopeOf(ctx), from)).map((r) => [r.month, r.count]));
}

/** T-2731: the clients that sent the most documents since `from`. */
export async function submittedByClient(ctx: QueueCtx, from: string, limit: number): Promise<{ id: string; name: string; count: number }[]> {
  return repo.submittedByClient(ctx.client, await scopeOf(ctx), from, limit);
}

export async function listClients(ctx: QueueCtx, q: QueueClientsQuery): Promise<QueueClientsResponse> {
  const base = await scopeOf(ctx);
  const filterHash = hashOf({ search: q.search ?? null, withPending: q.withPending });
  const after = q.cursor ? decodeCursor(q.cursor, 'name:asc', filterHash) : null;
  const rows = await repo.listClients(
    ctx.client,
    { firmId: base.firmId, userId: base.userId, staffOnly: base.staffOnly, viewModules: base.viewModules, search: q.search, withPending: q.withPending },
    after ? { name: after[0], id: after[1] } : null,
    q.limit + 1,
  );
  const page = rows.slice(0, q.limit);
  const last = page[page.length - 1];
  return {
    data: page.map((r) => ({ company: r.company, submittedCount: r.submittedCount, oldestSubmittedAt: r.oldestSubmittedAt })),
    nextCursor: rows.length > q.limit && last ? encodeCursor('name:asc', [last.name, last.company.id], filterHash) : null,
    limit: q.limit,
  };
}

// ----------------------------------------------------------- firm SLA setting

function settingsView(row: repo.FirmSettingsRow | null): FirmReviewSettingsView {
  if (!row) return { version: 0, slaHours: QUEUE_DEFAULT_SLA_HOURS, updatedAt: null, updatedBy: null };
  return {
    version: row.version,
    slaHours: row.slaHours,
    updatedAt: row.updatedAt,
    updatedBy: row.updatedBy ? { id: row.updatedBy, name: row.updatedByName ?? '' } : null,
  };
}

export async function getSettings(ctx: QueueCtx): Promise<FirmReviewSettingsView> {
  if (!ctx.permissions.has('company.view')) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'company.view' });
  return settingsView(await repo.findFirmSettings(ctx.client, ctx.firmId));
}

export async function updateSettings(ctx: QueueCtx, body: UpdateFirmReviewSettingsBody): Promise<FirmReviewSettingsView> {
  if (!ctx.permissions.has('settings.edit')) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'settings.edit' });
  const before = await repo.findFirmSettings(ctx.client, ctx.firmId);
  const stored = before?.version ?? 0;
  if (stored !== body.expectedVersion) throw new AppError('REVIEW_FIRM_SETTINGS_VERSION_CONFLICT', { current: stored });
  // The version-guarded write is the real check: a concurrent writer between the read and here makes it affect 0 rows.
  const ok = before
    ? await repo.updateFirmSettings(ctx.client, ctx.firmId, before.version, body.slaHours, ctx.userId)
    : await repo.insertFirmSettings(ctx.client, ctx.firmId, body.slaHours, ctx.userId);
  if (!ok) {
    const now = await repo.findFirmSettings(ctx.client, ctx.firmId);
    throw new AppError('REVIEW_FIRM_SETTINGS_VERSION_CONFLICT', { current: now?.version ?? 0 });
  }
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.REVIEW_FIRM_SETTINGS_CHANGED,
      scopeType: 'ca_firm',
      scopeId: ctx.firmId,
      entityType: 'review_firm_settings',
      entityId: ctx.firmId,
      summary: { from: { slaHours: before?.slaHours ?? QUEUE_DEFAULT_SLA_HOURS }, to: { slaHours: body.slaHours }, version: stored + 1 },
    },
    { userId: ctx.userId, ...(ctx.ip !== undefined ? { ip: ctx.ip } : {}), ...(ctx.requestId !== undefined ? { requestId: ctx.requestId } : {}) },
  );
  return settingsView(await repo.findFirmSettings(ctx.client, ctx.firmId));
}
