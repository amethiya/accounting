import { QUEUE_DEFAULT_SLA_HOURS, REVIEW_DOCUMENT_TYPES, } from '@books/shared';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import * as repo from './review.queue.repository.js';
import { toView } from './review.service.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';
export async function buildQueueCtx(input) {
    const { tenancy } = input;
    if (tenancy.scopeType !== 'ca_firm' || !tenancy.scopeId || tenancy.caFirmId !== tenancy.scopeId)
        throw new AppError('TENANCY_SCOPE_REQUIRED');
    const keys = await rbacService.getEffectivePermissions(input.userId, 'ca_firm', tenancy.scopeId);
    return {
        client: input.client,
        userId: input.userId,
        firmId: tenancy.scopeId,
        permissions: new Set(keys),
        ...(input.ip !== undefined ? { ip: input.ip } : {}),
        ...(input.requestId !== undefined ? { requestId: input.requestId } : {}),
    };
}
/** D2: the modules whose `<module>.<action>` the caller's firm role holds, over the reviewable document types. */
function modulesWith(ctx, action) {
    const out = new Set();
    for (const t of REVIEW_DOCUMENT_TYPES) {
        if (t.reviewable && ctx.permissions.has(`${t.module}.${action}`))
            out.add(t.module);
    }
    return [...out];
}
/** D1: visibility = firm + module filter + (staff rule unless firm-wide reach). Fail-closed: no `company.view`, no queue. */
async function scopeOf(ctx) {
    if (!ctx.permissions.has('company.view'))
        throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'company.view' });
    const wide = await tenancyService.hasFirmWideReach(ctx.client, ctx.userId, ctx.firmId);
    return { firmId: ctx.firmId, userId: ctx.userId, staffOnly: !wide, viewModules: modulesWith(ctx, 'view') };
}
// ------------------------------------------------------------------- cursors
const cursorInvalid = () => new AppError('REVIEW_CURSOR_INVALID');
const hashOf = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);
const cursorEnvelope = z.object({ sort: z.string(), values: z.tuple([z.string().min(1).max(200), z.string().uuid()]), filterHash: z.string().regex(/^[0-9a-f]{16}$/) });
function encodeCursor(sort, values, filterHash) {
    return Buffer.from(JSON.stringify({ sort, values, filterHash }), 'utf8').toString('base64url');
}
function decodeCursor(raw, sort, filterHash) {
    let parsed;
    try {
        parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    }
    catch {
        throw cursorInvalid();
    }
    const env = cursorEnvelope.safeParse(parsed);
    if (!env.success || env.data.sort !== sort || env.data.filterHash !== filterHash)
        throw cursorInvalid();
    return env.data.values;
}
/** The sort value is spliced into a typed cast, so it must be exactly the shape Postgres rendered. */
const SORT_VALUE_SHAPE = {
    submitted_at: /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?[+-]\d{2}(:\d{2})?$/,
    state_changed_at: /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?[+-]\d{2}(:\d{2})?$/,
    document_date: /^\d{4}-\d{2}-\d{2}$/,
    amount: /^\d{1,16}(\.\d{1,2})?$/,
};
// ---------------------------------------------------------------------- sort
const SORT_COLUMNS = {
    submittedAt: 'submitted_at',
    documentDate: 'document_date',
    amount: 'amount',
    stateChangedAt: 'state_changed_at',
};
function parseSort(sort, tab) {
    // Oldest first for the SLA queue; what came back or was just decided reads newest first.
    const text = sort ?? (tab === 'submitted' ? 'submittedAt:asc' : 'stateChangedAt:desc');
    const [field, dir] = text.split(':');
    const column = field ? SORT_COLUMNS[field] : undefined;
    if (!column || (dir !== 'asc' && dir !== 'desc')) {
        throw new AppError('REQUEST_SORT_FIELD_INVALID', { field: text, allowed: Object.keys(SORT_COLUMNS).join(', ') }, { fieldIssues: { sort: [{ code: 'OPTION_INVALID' }] } });
    }
    return { text, column, dir };
}
const filtersOf = (q) => ({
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
export async function listQueue(ctx, q) {
    const sort = parseSort(q.sort, q.state);
    const filters = filtersOf(q);
    const filterHash = hashOf({ state: q.state, ...filters });
    const after = q.cursor ? decodeCursor(q.cursor, sort.text, filterHash) : null;
    if (after && !SORT_VALUE_SHAPE[sort.column].test(after[0]))
        throw cursorInvalid();
    const scope = { ...(await scopeOf(ctx)), ...filters };
    const rows = await repo.listQueue(ctx.client, scope, q.state, sort, after ? { value: after[0], id: after[1] } : null, modulesWith(ctx, 'approve'), q.limit + 1);
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    return {
        data: page.map((r) => ({
            ...toView(r.item),
            company: r.company,
            submittedBy: { kind: 'person', id: r.item.submittedBy ?? r.item.createdBy, name: r.submitterName },
            ageHours: r.ageHours,
            overSla: r.overSla,
            canApprove: r.canApprove,
        })),
        nextCursor: rows.length > q.limit && last ? encodeCursor(sort.text, [last.sortValue, last.item.id], filterHash) : null,
        limit: q.limit,
    };
}
export async function getSummary(ctx, q) {
    const scope = { ...(await scopeOf(ctx)), ...filtersOf(q) };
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
/**
 * T-2703 (Q-DASH-09) - submitted items by absolute age (< 24 h, 24-72 h, > 72 h-7 d, > 7 d), in total and per client, under the
 * same reach as `getSummary`. `lastSubmittedAt` is additive to the ticket's shape (feeds the dashboard's last-activity).
 */
export async function queueAgeing(ctx) {
    const rows = await repo.ageingByClient(ctx.client, { ...(await scopeOf(ctx)) });
    const buckets = { lt24h: 0, h24to72: 0, d3to7: 0, gt7d: 0 };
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
export async function listClients(ctx, q) {
    const base = await scopeOf(ctx);
    const filterHash = hashOf({ search: q.search ?? null, withPending: q.withPending });
    const after = q.cursor ? decodeCursor(q.cursor, 'name:asc', filterHash) : null;
    const rows = await repo.listClients(ctx.client, { firmId: base.firmId, userId: base.userId, staffOnly: base.staffOnly, viewModules: base.viewModules, search: q.search, withPending: q.withPending }, after ? { name: after[0], id: after[1] } : null, q.limit + 1);
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    return {
        data: page.map((r) => ({ company: r.company, submittedCount: r.submittedCount, oldestSubmittedAt: r.oldestSubmittedAt })),
        nextCursor: rows.length > q.limit && last ? encodeCursor('name:asc', [last.name, last.company.id], filterHash) : null,
        limit: q.limit,
    };
}
// ----------------------------------------------------------- firm SLA setting
function settingsView(row) {
    if (!row)
        return { version: 0, slaHours: QUEUE_DEFAULT_SLA_HOURS, updatedAt: null, updatedBy: null };
    return {
        version: row.version,
        slaHours: row.slaHours,
        updatedAt: row.updatedAt,
        updatedBy: row.updatedBy ? { id: row.updatedBy, name: row.updatedByName ?? '' } : null,
    };
}
export async function getSettings(ctx) {
    if (!ctx.permissions.has('company.view'))
        throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'company.view' });
    return settingsView(await repo.findFirmSettings(ctx.client, ctx.firmId));
}
export async function updateSettings(ctx, body) {
    if (!ctx.permissions.has('settings.edit'))
        throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'settings.edit' });
    const before = await repo.findFirmSettings(ctx.client, ctx.firmId);
    const stored = before?.version ?? 0;
    if (stored !== body.expectedVersion)
        throw new AppError('REVIEW_FIRM_SETTINGS_VERSION_CONFLICT', { current: stored });
    // The version-guarded write is the real check: a concurrent writer between the read and here makes it affect 0 rows.
    const ok = before
        ? await repo.updateFirmSettings(ctx.client, ctx.firmId, before.version, body.slaHours, ctx.userId)
        : await repo.insertFirmSettings(ctx.client, ctx.firmId, body.slaHours, ctx.userId);
    if (!ok) {
        const now = await repo.findFirmSettings(ctx.client, ctx.firmId);
        throw new AppError('REVIEW_FIRM_SETTINGS_VERSION_CONFLICT', { current: now?.version ?? 0 });
    }
    await recordOn(ctx.client, {
        action: AUDIT_ACTIONS.REVIEW_FIRM_SETTINGS_CHANGED,
        scopeType: 'ca_firm',
        scopeId: ctx.firmId,
        entityType: 'review_firm_settings',
        entityId: ctx.firmId,
        summary: { from: { slaHours: before?.slaHours ?? QUEUE_DEFAULT_SLA_HOURS }, to: { slaHours: body.slaHours }, version: stored + 1 },
    }, { userId: ctx.userId, ...(ctx.ip !== undefined ? { ip: ctx.ip } : {}), ...(ctx.requestId !== undefined ? { requestId: ctx.requestId } : {}) });
    return settingsView(await repo.findFirmSettings(ctx.client, ctx.firmId));
}
//# sourceMappingURL=review.queue.service.js.map