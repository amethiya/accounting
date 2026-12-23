import type {
  PracticeClientRequestClientsResponse,
  PracticeClientRequestListQuery,
  PracticeClientRequestListResponse,
  PracticeClientRequestRow,
  PracticeClientRequestSummaryView,
} from '@books/shared';
import { PRACTICE_CLIENT_REQUEST_CLIENTS_MAX, PRACTICE_CLIENT_REQUEST_SORTS } from '@books/shared';
import type { PoolClient } from 'pg';

import { visibleLinkTypes } from './client-requests.links.js';
import * as repo from './client-requests.practice.repository.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import * as rbacService from '../rbac/rbac.service.js';
import { shapeActors } from '../review/review.read.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-1803 - the firm's cross-client request list, summary and client facet. Read-only (D3): replying or resolving
 * goes through the company routes. Visibility = RLS firm branch + staff rule (no firm-wide reach means assigned
 * clients only) + the link filter on the firm assignment's module `.view` keys (D2). Fail-closed on `tasks.view`.
 */

export interface PracticeCtx {
  client: PoolClient;
  userId: string;
  firmId: string;
  permissions: ReadonlySet<PermissionKey>;
}

export async function buildCtx(input: { client: PoolClient; userId: string; tenancy: TenancyContext }): Promise<PracticeCtx> {
  const { tenancy } = input;
  if (tenancy.scopeType !== 'ca_firm' || !tenancy.scopeId || tenancy.caFirmId !== tenancy.scopeId) throw new AppError('TENANCY_SCOPE_REQUIRED');
  const keys = await rbacService.getEffectivePermissions(input.userId, 'ca_firm', tenancy.scopeId);
  return { client: input.client, userId: input.userId, firmId: tenancy.scopeId, permissions: new Set(keys) };
}

async function scopeOf(ctx: PracticeCtx): Promise<repo.PracticeScope> {
  if (!ctx.permissions.has('tasks.view')) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'tasks.view' });
  const wide = await tenancyService.hasFirmWideReach(ctx.client, ctx.userId, ctx.firmId);
  return { firmId: ctx.firmId, userId: ctx.userId, staffOnly: !wide, visibleLinkTypes: visibleLinkTypes(ctx) };
}

function sortOf(raw: string | undefined): repo.PracticeSortKey {
  if (raw === undefined) return 'lastActivity:desc';
  const allowed = PRACTICE_CLIENT_REQUEST_SORTS as readonly string[];
  if (!allowed.includes(raw)) {
    throw new AppError('REQUEST_SORT_FIELD_INVALID', { field: raw, allowed: allowed.join(', ') }, { fieldIssues: { sort: [{ code: 'OPTION_INVALID' }] } });
  }
  return raw as repo.PracticeSortKey;
}

export async function list(ctx: PracticeCtx, q: PracticeClientRequestListQuery): Promise<PracticeClientRequestListResponse> {
  const scope = await scopeOf(ctx);
  const sort = sortOf(q.sort);
  const { rows, total } = await repo.list(
    ctx.client,
    scope,
    {
      statuses: q.status?.length ? q.status : ['open'],
      ...(q.kind?.length ? { kinds: q.kind } : {}),
      ...(q.waitingOn ? { waitingOn: q.waitingOn } : {}),
      ...(q.companyId ? { companyId: q.companyId } : {}),
      ...(q.overdue ? { overdue: true } : {}),
      ...(q.search ? { search: q.search } : {}),
    },
    sort,
    q.page,
    q.pageSize,
  );

  // `client_request_messages` has no firm RLS branch (T-1801), so the raiser comes from `created_by`, which equals the
  // author of the `raised` event, and the message count is the stored shared count (internal notes are not counted here).
  const refFor = (r: repo.PracticeRequestDbRow) => ({
    userId: r.created_by,
    viaType: r.raised_side === 'practice' ? 'ca_firm' : 'company',
    viaId: r.raised_side === 'practice' ? r.ca_firm_id : r.company_id,
  });
  // Firm-scope reader: people are shown by name (the company-side firm masking does not apply), so companyId is unused.
  const actor = await shapeActors(
    { client: ctx.client, companyId: rows[0]?.company_id ?? '', actor: { userId: ctx.userId }, via: { scopeType: 'ca_firm', scopeId: ctx.firmId }, permissions: ctx.permissions },
    rows.map(refFor),
  );

  const data: PracticeClientRequestRow[] = rows.map((r) => ({
    id: r.id,
    ref: `REQ-${r.seq}`,
    kind: r.kind,
    status: r.status,
    waitingOn: r.waiting_on,
    title: r.title,
    priority: r.priority,
    dueOn: r.due_on,
    overdue: r.overdue,
    periodLabel: r.period_label,
    link: r.link_type !== null && r.link_id !== null ? { type: r.link_type, id: r.link_id, summary: r.linked_summary } : null,
    raisedBy: actor(refFor(r)),
    raisedSide: r.raised_side,
    createdAt: r.created_at.toISOString(),
    lastActivityAt: r.last_message_at.toISOString(),
    messageCount: r.shared_message_count,
    fileCount: r.file_count,
    version: r.version,
    company: { id: r.company_id, name: r.company_name },
  }));
  return { data, page: q.page, pageSize: q.pageSize, total, totalPages: Math.max(1, Math.ceil(total / q.pageSize)) };
}

export async function summary(ctx: PracticeCtx): Promise<PracticeClientRequestSummaryView> {
  return repo.summary(ctx.client, await scopeOf(ctx));
}

export async function clients(ctx: PracticeCtx): Promise<PracticeClientRequestClientsResponse> {
  const rows = await repo.clients(ctx.client, await scopeOf(ctx), PRACTICE_CLIENT_REQUEST_CLIENTS_MAX + 1);
  const truncated = rows.length > PRACTICE_CLIENT_REQUEST_CLIENTS_MAX;
  return { clients: truncated ? rows.slice(0, PRACTICE_CLIENT_REQUEST_CLIENTS_MAX) : rows, truncated };
}

/** Open and overdue requests per client, for the screens that show every client at once (T-2703, T-2621). */
export async function countsByClient(ctx: PracticeCtx): ReturnType<typeof repo.countsByClient> {
  return repo.countsByClient(ctx.client, await scopeOf(ctx));
}
