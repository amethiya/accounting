import { REVIEW_DOCUMENT_TYPES, reviewSnapshot, CLIENT_HOME_LATEST_RETURNED_MAX, CLIENT_HOME_NOTE_MAX, } from '@books/shared';
import { getReviewAdapter, listReviewAdapters } from './review.registry.js';
import * as repo from './review.repository.js';
import { directPostAllowedBy, isReviewerWith, isReviewSide, keyOf, routingFrom, toView, } from './review.service.js';
import { AppError } from '../../common/errors.js';
import * as authService from '../auth/auth.service.js';
import * as settingsService from '../settings/settings.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';
/**
 * T-1003 — review reads. Every read filters by the document type's
 * `<module>.view` from the admitting assignment's set (D1), shapes people for
 * the viewer (D2) and computes capabilities from the same authority functions
 * the actions use (D4). Read-only: nothing here writes.
 */
const SORT_COLUMNS = {
    submittedAt: 'submitted_at',
    documentDate: 'document_date',
    amount: 'amount',
    stateChangedAt: 'state_changed_at',
};
const has = (ctx, key) => ctx.permissions.has(key);
/** Review reads are for the company and its firm only (T-1001 D5; partner and platform admissions are not reviewers). */
export function assertReviewSide(ctx) {
    if (!isReviewSide(ctx))
        throw new AppError('REVIEW_ADMISSION_NOT_ALLOWED');
}
/** The permission modules whose `.view` (or other action) the caller holds, over the reviewable document types. */
export function modulesWith(ctx, action) {
    const out = new Set();
    for (const t of REVIEW_DOCUMENT_TYPES) {
        if (t.reviewable && has(ctx, `${t.module}.${action}`))
            out.add(t.module);
    }
    return [...out];
}
/**
 * T-1605 D6: an item whose module the caller cannot view is still visible when the adapter's `ownerKeys.view` is held
 * and the caller created or submitted it. Read visibility only; never grants approve, reject or edit.
 */
function ownVisible(ctx, item) {
    if (item.createdBy !== ctx.actor.userId && item.submittedBy !== ctx.actor.userId)
        return false;
    const owner = listReviewAdapters().find((a) => a.type === item.documentType)?.ownerKeys;
    return owner !== undefined && has(ctx, owner.view);
}
async function isOwn(ctx, adapter, documentId) {
    return adapter.ownerKeys ? adapter.ownerKeys.applies(ctx, documentId) : false;
}
/** The document types the caller may read as their own through `ownerKeys.view` (list filter). */
function ownViewTypes(ctx) {
    return listReviewAdapters()
        .filter((a) => a.ownerKeys && has(ctx, a.ownerKeys.view))
        .map((a) => a.type);
}
/** D1: an item of a module the caller cannot view does not exist for them. */
export async function loadVisibleItem(ctx, itemId) {
    assertReviewSide(ctx);
    const item = await repo.findById(ctx.client, ctx.companyId, itemId);
    if (!item)
        throw new AppError('REVIEW_ITEM_NOT_FOUND');
    if (!has(ctx, `${item.module}.view`) && !ownVisible(ctx, item))
        throw new AppError('REVIEW_ITEM_NOT_FOUND');
    return item;
}
export const sawInternal = (ctx) => ctx.via.scopeType === 'ca_firm';
async function managingOf(ctx) {
    return tenancyService.getManagingEngagement(ctx.client, ctx.companyId);
}
/**
 * D2 — Q-REV-06 A. A viewer admitted via the company sees an actor who acted
 * via a CA firm as the firm, never the person; a viewer admitted via a firm
 * sees persons. Company actors are always persons.
 */
export async function shapeActors(ctx, refs) {
    const maskFirms = ctx.via.scopeType === 'company';
    const isFirm = (r) => maskFirms && r.viaType === 'ca_firm' && r.viaId !== null;
    const firmIds = [...new Set(refs.filter(isFirm).map((r) => r.viaId))];
    const firmNames = new Map();
    for (const id of firmIds) {
        const found = await tenancyService.describeScope(ctx.client, { scopeType: 'ca_firm', scopeId: id });
        firmNames.set(id, found?.name ?? '');
    }
    const personIds = [...new Set(refs.filter((r) => !isFirm(r)).map((r) => r.userId))];
    const people = new Map((await authService.getUserBasics(personIds)).map((p) => [p.id, p.fullName]));
    return (r) => isFirm(r)
        ? { kind: 'firm', id: r.viaId, name: firmNames.get(r.viaId) ?? '' }
        : { kind: 'person', id: r.userId, name: people.get(r.userId) ?? '' };
}
// ------------------------------------------------------------- capabilities
const isMaker = (ctx, item) => ctx.actor.userId === item.submittedBy || ctx.actor.userId === item.createdBy;
/** The same predicate `open`, `approve` and `reject` enforce (T-1001 D5-D7), as a boolean. */
function mayReview(ctx, item, managing) {
    return item.state === 'submitted' && has(ctx, keyOf({ module: item.module }, 'approve')) && isReviewerWith(ctx, item, managing) && !isMaker(ctx, item);
}
export function capabilitiesOf(ctx, item, adapter, managing, directPostAllowed, documentEditable, ownDocument = false) {
    const reviewSide = isReviewSide(ctx);
    const key = (action) => has(ctx, keyOf(adapter, action)) || (ownDocument && (action === 'create' || action === 'edit') && !!adapter.ownerKeys && has(ctx, adapter.ownerKeys[action]));
    const state = item?.state ?? null;
    const authorState = item ? state === 'draft' || state === 'returned' : documentEditable;
    const review = !!item && mayReview(ctx, item, managing);
    const closed = state === 'discarded' || state === 'voided';
    const canComment = reviewSide && !!item && !closed && key('edit');
    return {
        canSubmit: reviewSide && authorState && key('create'),
        canWithdraw: !!item && state === 'submitted' && item.submittedBy === ctx.actor.userId && item.reviewStartedAt === null && key('create'),
        canOpen: review,
        canApprove: review,
        canReject: review,
        editMode: review ? 'reviewer' : reviewSide && authorState && key('edit') ? 'author' : null,
        canDiscard: !!item && (state === 'draft' || state === 'returned') && key('edit') && (adapter.numbering !== 'on_submit' || key('delete')),
        canComment,
        canCommentInternal: canComment && sawInternal(ctx),
        directPostAllowed: directPostAllowed && key('approve'),
    };
}
// -------------------------------------------------------------------- shaping
/** One batch for a page: identities and reviewer names are looked up once, never per row. */
async function summariesOf(ctx, items, managing) {
    const events = ctx.via.scopeType === 'company' ? await repo.listActorEvents(ctx.client, ctx.companyId, items.map((i) => i.id)) : [];
    const viaOf = (item, userId, kinds, pick) => {
        const mine = events.filter((e) => e.itemId === item.id && e.actorId === userId && kinds.includes(e.kind));
        const e = pick === 'first' ? mine[0] : mine[mine.length - 1];
        return { userId, viaType: e?.viaType ?? 'company', viaId: e?.viaId ?? null };
    };
    const refs = items.map((item) => ({
        submitted: item.submittedBy ? viaOf(item, item.submittedBy, ['submitted'], 'last') : null,
        decided: item.decidedBy ? viaOf(item, item.decidedBy, ['approved', 'returned'], 'last') : null,
        started: item.reviewStartedBy ? viaOf(item, item.reviewStartedBy, ['review_started', 'reviewer_edited'], 'first') : null,
    }));
    const all = refs.flatMap((r) => [r.submitted, r.decided, r.started]).filter((r) => r !== null);
    const actor = await shapeActors(ctx, all);
    const firmName = managing?.caFirmName ?? '';
    const edited = await repo.findReviewerEdited(ctx.client, ctx.companyId, items.map((i) => i.id));
    return items.map((item, i) => {
        const r = refs[i];
        // D5: the firm is the reviewer only while its engagement is still the managing one; otherwise the company's own people.
        const firmReviews = item.route === 'practice' && managing !== null && managing.caFirmId === item.caFirmId;
        return {
            ...toView(item),
            submittedBy: actor(r.submitted ?? { userId: item.createdBy, viaType: 'company', viaId: null }),
            decidedBy: r.decided ? actor(r.decided) : null,
            reviewStartedBy: r.started ? actor(r.started) : null,
            reviewer: firmReviews && item.caFirmId ? { kind: 'firm', id: item.caFirmId, name: firmName } : { kind: 'company' },
            canApprove: mayReview(ctx, item, managing),
            reviewerEdited: edited.has(item.id),
            ...(sawInternal(ctx) ? { internalCommentCount: item.internalCommentCount } : {}),
        };
    });
}
const parseSnapshot = (raw) => {
    if (raw === null || raw === undefined)
        return null;
    const parsed = reviewSnapshot.safeParse(raw);
    return parsed.success ? parsed.data : null;
};
// ---------------------------------------------------------------------- reads
function parseSort(sort) {
    if (!sort)
        return { column: 'state_changed_at', dir: 'desc' };
    const [field, dir] = sort.split(':');
    const column = field ? SORT_COLUMNS[field] : undefined;
    if (!column || (dir !== 'asc' && dir !== 'desc')) {
        throw new AppError('REQUEST_SORT_FIELD_INVALID', { field: sort, allowed: Object.keys(SORT_COLUMNS).join(', ') }, { fieldIssues: { sort: [{ code: 'OPTION_INVALID' }] } });
    }
    return { column, dir };
}
/** The visibility part of every list filter: modules the caller can view, plus their own documents (T-1605 D6). */
function visibilityFilter(ctx) {
    return {
        modules: modulesWith(ctx, 'view'),
        ...(ownViewTypes(ctx).length ? { ownTypes: ownViewTypes(ctx), ownUserId: ctx.actor.userId } : {}),
    };
}
export async function listItems(ctx, q) {
    assertReviewSide(ctx);
    const sort = parseSort(q.sort);
    const managing = await managingOf(ctx);
    const filter = {
        ...visibilityFilter(ctx),
        ...(q.state?.length ? { states: q.state } : {}),
        ...(q.documentType?.length ? { documentTypes: q.documentType } : {}),
        ...(q.mine === 'submitted' ? { submittedBy: ctx.actor.userId } : {}),
        ...(q.mine === 'created' ? { createdBy: ctx.actor.userId } : {}),
        ...(q.search ? { search: q.search } : {}),
        ...(q.dateFrom ? { dateFrom: q.dateFrom } : {}),
        ...(q.dateTo ? { dateTo: q.dateTo } : {}),
        ...(q.awaiting === 'me'
            ? {
                awaiting: {
                    userId: ctx.actor.userId,
                    approveModules: modulesWith(ctx, 'approve'),
                    viaType: ctx.via.scopeType,
                    viaId: ctx.via.scopeId,
                    managingFirmId: managing?.caFirmId ?? null,
                },
            }
            : {}),
    };
    const { rows, total } = await repo.listItems(ctx.client, ctx.companyId, filter, sort, q.page, q.pageSize);
    return { data: await summariesOf(ctx, rows, managing), page: q.page, pageSize: q.pageSize, total, totalPages: Math.max(1, Math.ceil(total / q.pageSize)) };
}
export async function getItem(ctx, itemId) {
    const item = await loadVisibleItem(ctx, itemId);
    const adapter = getReviewAdapter(item.documentType);
    const managing = await managingOf(ctx);
    const res = await settingsService.resolveReviewPolicy(ctx.client, ctx.companyId, item.documentType);
    const [summary] = await summariesOf(ctx, [item], managing);
    // D5: one adapter call each; nothing per line. A discarded draft's document is gone, so its last timeline snapshot stands in.
    let snapshot = null;
    let live = false;
    try {
        snapshot = (await adapter.load(ctx, item.documentId, { lock: false })).snapshot;
        live = true;
    }
    catch (err) {
        if (!(err instanceof AppError) || err.reason !== 'REVIEW_DOCUMENT_NOT_FOUND')
            throw err;
        snapshot = parseSnapshot(await repo.findLatestSnapshot(ctx.client, ctx.companyId, item.id));
    }
    const open = item.state === 'submitted' || item.state === 'draft' || item.state === 'returned';
    // The newest submission is the item's current content while submitted, so the one before it is "the last submission".
    const submitted = open ? await repo.listSubmittedSnapshots(ctx.client, ctx.companyId, item.id, 2) : [];
    const previousSnapshot = open ? parseSnapshot(submitted[item.state === 'submitted' ? 1 : 0]) : null;
    let validation = null;
    let voucherPreview = null;
    if (open && live) {
        const check = await adapter.validate(ctx, item.documentId);
        validation = {
            blocking: check.blocking.map((b) => ({ reason: b.reason, ...(b.params ? { params: b.params } : {}) })),
            warnings: check.warnings.map((w) => ({ reason: w.code, ...(w.params ? { params: w.params } : {}) })),
        };
        voucherPreview = await adapter.toVoucher(ctx, item.documentId);
    }
    return {
        item: summary,
        snapshot,
        previousSnapshot,
        voucherPreview,
        validation,
        capabilities: capabilitiesOf(ctx, item, adapter, managing, directPostAllowedBy(res, ctx.via), live, await isOwn(ctx, adapter, item.documentId)),
        managingFirm: managing ? { id: managing.caFirmId, name: managing.caFirmName } : null,
    };
}
export async function listEvents(ctx, itemId) {
    const item = await loadVisibleItem(ctx, itemId);
    const rows = await repo.listEvents(ctx.client, ctx.companyId, item.id);
    const actor = await shapeActors(ctx, rows.map((r) => ({ userId: r.actorId, viaType: r.viaType, viaId: r.viaId })));
    return rows.map((r) => ({
        seq: r.seq,
        kind: r.kind,
        fromState: r.fromState,
        toState: r.toState,
        itemVersion: r.itemVersion,
        actor: actor({ userId: r.actorId, viaType: r.viaType, viaId: r.viaId }),
        at: r.at,
        commentId: r.commentId,
        details: r.details,
        hasSnapshot: r.hasSnapshot,
    }));
}
export async function getEventSnapshots(ctx, itemId, seq) {
    const item = await loadVisibleItem(ctx, itemId);
    const found = await repo.findEventSnapshots(ctx.client, ctx.companyId, item.id, seq);
    if (!found)
        throw new AppError('REVIEW_ITEM_NOT_FOUND');
    return { seq, snapshot: parseSnapshot(found.snapshot), beforeSnapshot: parseSnapshot(found.beforeSnapshot) };
}
/** D6 — the voucher page asks this for a document that may never have been submitted. */
export async function getStatus(ctx, documentType, documentId) {
    assertReviewSide(ctx);
    const adapter = getReviewAdapter(documentType);
    if (!has(ctx, `${adapter.module}.view`) && !(adapter.ownerKeys && has(ctx, adapter.ownerKeys.view) && (await isOwn(ctx, adapter, documentId)))) {
        throw new AppError('RBAC_PERMISSION_MISSING', { permission: `${adapter.module}.view` });
    }
    const item = await repo.findByDocument(ctx.client, ctx.companyId, documentType, documentId);
    const doc = item ? null : await adapter.load(ctx, documentId, { lock: false });
    const managing = await managingOf(ctx);
    const res = await settingsService.resolveReviewPolicy(ctx.client, ctx.companyId, documentType);
    const routing = routingFrom(res);
    const [summary] = item ? await summariesOf(ctx, [item], managing) : [];
    return {
        item: summary ?? null,
        policy: {
            policy: routing.policy,
            source: routing.policySource,
            route: routing.route,
            routeFallback: routing.routeFallback,
            managingFirm: res.managingFirm,
        },
        capabilities: capabilitiesOf(ctx, item, adapter, managing, directPostAllowedBy(res, ctx.via), doc?.status === 'editable', await isOwn(ctx, adapter, documentId)),
    };
}
// ------------------------------------------------------------ T-1804 home
/** Whether the caller can author any reviewable document (own `.create`, or an adapter's own-document create key). */
export function canSubmitAny(ctx) {
    if (REVIEW_DOCUMENT_TYPES.some((t) => t.reviewable && has(ctx, `${t.module}.create`)))
        return true;
    return listReviewAdapters().some((a) => a.ownerKeys && has(ctx, a.ownerKeys.create));
}
/**
 * T-1804 D3: the caller's own submissions through the same visibility filter as `GET /review/items?mine=submitted`,
 * so the counts match that list. `note` is the latest shared rejection comment, never an internal one.
 */
export async function submissionsSummary(ctx) {
    assertReviewSide(ctx);
    const base = { ...visibilityFilter(ctx), submittedBy: ctx.actor.userId };
    const counts = await repo.countSubmissions(ctx.client, ctx.companyId, base);
    const { rows } = await repo.listItems(ctx.client, ctx.companyId, { ...base, states: ['returned'] }, { column: 'state_changed_at', dir: 'desc' }, 1, CLIENT_HOME_LATEST_RETURNED_MAX);
    const notes = await repo.latestRejectionNotes(ctx.client, ctx.companyId, rows.map((r) => r.id));
    return {
        ...counts,
        latestReturned: rows.map((r) => {
            const note = notes.get(r.id);
            return {
                reviewItemId: r.id,
                documentType: r.documentType,
                documentId: r.documentId,
                label: r.documentNumber ?? r.voucherNumber ?? r.description ?? r.documentType,
                returnedAt: r.decidedAt ?? r.stateChangedAt,
                note: note === undefined ? null : note.slice(0, CLIENT_HOME_NOTE_MAX),
            };
        }),
    };
}
/** T-1804 D4: review events from the other side of the viewer, on items the caller may see, shaped for the viewer. */
export async function recentSharedEvents(ctx, viewerSide, days, limit) {
    assertReviewSide(ctx);
    const rows = await repo.recentSharedEvents(ctx.client, ctx.companyId, visibilityFilter(ctx), viewerSide, days, limit);
    const actor = await shapeActors(ctx, rows.map((r) => ({ userId: r.actorId, viaType: r.viaType, viaId: r.viaId })));
    return rows.map((r) => ({
        at: r.at,
        event: r.kind,
        actor: actor({ userId: r.actorId, viaType: r.viaType, viaId: r.viaId }),
        itemId: r.itemId,
        documentId: r.documentId,
        documentType: r.documentType,
        label: r.label,
    }));
}
//# sourceMappingURL=review.read.service.js.map