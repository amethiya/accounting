import {
  REVIEW_DOCUMENT_TYPES,
  reviewSnapshot,
  CLIENT_HOME_LATEST_RETURNED_MAX,
  CLIENT_HOME_NOTE_MAX,
  type ClientHomeSubmissions,
  type ReviewActor,
  type ReviewCapabilities,
  type ReviewEventSnapshotsView,
  type ReviewEventView,
  type ReviewItemDetailView,
  type ReviewItemListQuery,
  type ReviewItemSummaryView,
  type ReviewSnapshot,
  type ReviewStatusView,
} from '@books/shared';
import type { Paginated } from '@books/shared';

import * as approvals from './review.approvals.service.js';
import { getReviewAdapter, listReviewAdapters } from './review.registry.js';
import * as repo from './review.repository.js';
import {
  approvalRuleFor,
  directPostAllowedBy,
  isReviewerWith,
  isReviewSide,
  keyOf,
  routingFrom,
  toView,
} from './review.service.js';
import type { ReviewAdapter, ReviewCtx, ReviewItemRow, ReviewState } from './review.types.js';
import { AppError } from '../../common/errors.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import * as authService from '../auth/auth.service.js';
import * as settingsService from '../settings/settings.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-1003 — review reads. Every read filters by the document type's
 * `<module>.view` from the admitting assignment's set (D1), shapes people for
 * the viewer (D2) and computes capabilities from the same authority functions
 * the actions use (D4). Read-only: nothing here writes.
 */

const SORT_COLUMNS: Record<string, repo.ItemSortColumn> = {
  submittedAt: 'submitted_at',
  documentDate: 'document_date',
  amount: 'amount',
  stateChangedAt: 'state_changed_at',
};

export type Managing = { caFirmId: string; caFirmName: string } | null;

const has = (ctx: ReviewCtx, key: string): boolean => ctx.permissions.has(key as PermissionKey);

/** Review reads are for the company and its firm only (T-1001 D5; partner and platform admissions are not reviewers). */
export function assertReviewSide(ctx: ReviewCtx): void {
  if (!isReviewSide(ctx)) throw new AppError('REVIEW_ADMISSION_NOT_ALLOWED');
}

/** The permission modules whose `.view` (or other action) the caller holds, over the reviewable document types. */
export function modulesWith(ctx: ReviewCtx, action: 'view' | 'approve'): string[] {
  const out = new Set<string>();
  for (const t of REVIEW_DOCUMENT_TYPES) {
    if (t.reviewable && has(ctx, `${t.module}.${action}`)) out.add(t.module);
  }
  return [...out];
}

/**
 * T-1605 D6: an item whose module the caller cannot view is still visible when the adapter's `ownerKeys.view` is held
 * and the caller created or submitted it. Read visibility only; never grants approve, reject or edit.
 */
function ownVisible(ctx: ReviewCtx, item: ReviewItemRow): boolean {
  if (item.createdBy !== ctx.actor.userId && item.submittedBy !== ctx.actor.userId) return false;
  const owner = listReviewAdapters().find((a) => a.type === item.documentType)?.ownerKeys;
  return owner !== undefined && has(ctx, owner.view);
}

async function isOwn(ctx: ReviewCtx, adapter: ReviewAdapter, documentId: string): Promise<boolean> {
  return adapter.ownerKeys ? adapter.ownerKeys.applies(ctx, documentId) : false;
}

/** The document types the caller may read as their own through `ownerKeys.view` (list filter). */
function ownViewTypes(ctx: ReviewCtx): string[] {
  return listReviewAdapters()
    .filter((a) => a.ownerKeys && has(ctx, a.ownerKeys.view))
    .map((a) => a.type);
}

/** D1: an item of a module the caller cannot view does not exist for them. */
export async function loadVisibleItem(ctx: ReviewCtx, itemId: string): Promise<ReviewItemRow> {
  assertReviewSide(ctx);
  const item = await repo.findById(ctx.client, ctx.companyId, itemId);
  if (!item) throw new AppError('REVIEW_ITEM_NOT_FOUND');
  if (!has(ctx, `${item.module}.view`) && !ownVisible(ctx, item)) throw new AppError('REVIEW_ITEM_NOT_FOUND');
  return item;
}

export const sawInternal = (ctx: Pick<ReviewCtx, 'via'>): boolean => ctx.via.scopeType === 'ca_firm';

async function managingOf(ctx: ReviewCtx): Promise<Managing> {
  return tenancyService.getManagingEngagement(ctx.client, ctx.companyId);
}

// ---------------------------------------------------------------- identities

interface ActorRef {
  userId: string;
  viaType: string;
  viaId: string | null;
}


/**
 * D2 — Q-REV-06 A. A viewer admitted via the company sees an actor who acted
 * via a CA firm as the firm, never the person; a viewer admitted via a firm
 * sees persons. Company actors are always persons.
 */
export async function shapeActors(ctx: ReviewCtx, refs: ActorRef[]): Promise<(r: ActorRef) => ReviewActor> {
  const maskFirms = ctx.via.scopeType === 'company';
  const isFirm = (r: ActorRef): r is ActorRef & { viaId: string } => maskFirms && r.viaType === 'ca_firm' && r.viaId !== null;
  const firmIds = [...new Set(refs.filter(isFirm).map((r) => r.viaId))];
  const firmNames = new Map<string, string>();
  for (const id of firmIds) {
    const found = await tenancyService.describeScope(ctx.client, { scopeType: 'ca_firm', scopeId: id });
    firmNames.set(id, found?.name ?? '');
  }
  const personIds = [...new Set(refs.filter((r) => !isFirm(r)).map((r) => r.userId))];
  const people = new Map((await authService.getUserBasics(personIds)).map((p) => [p.id, p.fullName]));
  return (r) =>
    isFirm(r)
      ? { kind: 'firm', id: r.viaId, name: firmNames.get(r.viaId) ?? '' }
      : { kind: 'person', id: r.userId, name: people.get(r.userId) ?? '' };
}

// ------------------------------------------------------------- capabilities

const isMaker = (ctx: ReviewCtx, item: ReviewItemRow): boolean => ctx.actor.userId === item.submittedBy || ctx.actor.userId === item.createdBy;

/** The same predicate `open`, `approve` and `reject` enforce (T-1001 D5-D7), as a boolean. */
function mayReview(ctx: ReviewCtx, item: ReviewItemRow, managing: Managing): boolean {
  return item.state === 'submitted' && has(ctx, keyOf({ module: item.module as ReviewAdapter['module'] }, 'approve')) && isReviewerWith(ctx, item, managing) && !isMaker(ctx, item);
}

/** M20: `mayReview`, and the waiting approval level is this caller's to give. */
function mayApprove(ctx: ReviewCtx, item: ReviewItemRow, managing: Managing): boolean {
  return mayReview(ctx, item, managing) && approvals.mayGive(item, approvals.pendingStep(item, managing), ctx.actor.userId, ctx.approver);
}

export function capabilitiesOf(
  ctx: ReviewCtx,
  item: ReviewItemRow | null,
  adapter: Pick<ReviewAdapter, 'module' | 'numbering' | 'ownerKeys'>,
  managing: Managing,
  directPostAllowed: boolean,
  documentEditable: boolean,
  ownDocument = false,
): ReviewCapabilities {
  const reviewSide = isReviewSide(ctx);
  const key = (action: 'create' | 'edit' | 'delete' | 'approve'): boolean =>
    has(ctx, keyOf(adapter, action)) || (ownDocument && (action === 'create' || action === 'edit') && !!adapter.ownerKeys && has(ctx, adapter.ownerKeys[action]));
  const state: ReviewState | null = item?.state ?? null;
  const authorState = item ? state === 'draft' || state === 'returned' : documentEditable;
  const review = !!item && mayReview(ctx, item, managing);
  const closed = state === 'discarded' || state === 'voided';
  const canComment = reviewSide && !!item && !closed && key('edit');
  return {
    canSubmit: reviewSide && authorState && key('create'),
    canWithdraw: !!item && state === 'submitted' && item.submittedBy === ctx.actor.userId && item.reviewStartedAt === null && key('create'),
    canOpen: review,
    canApprove: !!item && mayApprove(ctx, item, managing),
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
async function summariesOf(ctx: ReviewCtx, items: ReviewItemRow[], managing: Managing): Promise<ReviewItemSummaryView[]> {
  const events = ctx.via.scopeType === 'company' ? await repo.listActorEvents(ctx.client, ctx.companyId, items.map((i) => i.id)) : [];
  const viaOf = (item: ReviewItemRow, userId: string, kinds: string[], pick: 'first' | 'last'): ActorRef => {
    const mine = events.filter((e) => e.itemId === item.id && e.actorId === userId && kinds.includes(e.kind));
    const e = pick === 'first' ? mine[0] : mine[mine.length - 1];
    return { userId, viaType: e?.viaType ?? 'company', viaId: e?.viaId ?? null };
  };
  const refs = items.map((item) => ({
    submitted: item.submittedBy ? viaOf(item, item.submittedBy, ['submitted'], 'last') : null,
    decided: item.decidedBy ? viaOf(item, item.decidedBy, ['approved', 'returned'], 'last') : null,
    started: item.reviewStartedBy ? viaOf(item, item.reviewStartedBy, ['review_started', 'reviewer_edited'], 'first') : null,
  }));
  const all = refs.flatMap((r) => [r.submitted, r.decided, r.started]).filter((r): r is ActorRef => r !== null);
  const actor = await shapeActors(ctx, all);
  const firmName = managing?.caFirmName ?? '';
  const edited = await repo.findReviewerEdited(ctx.client, ctx.companyId, items.map((i) => i.id));

  return items.map((item, i) => {
    const r = refs[i]!;
    // D5: the firm is the reviewer only while its engagement is still the managing one; otherwise the company's own people.
    const firmReviews = item.route === 'practice' && managing !== null && managing.caFirmId === item.caFirmId;
    return {
      ...toView(item),
      submittedBy: actor(r.submitted ?? { userId: item.createdBy, viaType: 'company', viaId: null }),
      decidedBy: r.decided ? actor(r.decided) : null,
      reviewStartedBy: r.started ? actor(r.started) : null,
      reviewer: firmReviews && item.caFirmId ? { kind: 'firm', id: item.caFirmId, name: firmName } : { kind: 'company' },
      canApprove: mayApprove(ctx, item, managing),
      reviewerEdited: edited.has(item.id),
      ...(sawInternal(ctx) ? { internalCommentCount: item.internalCommentCount } : {}),
    };
  });
}

const parseSnapshot = (raw: unknown): ReviewSnapshot | null => {
  if (raw === null || raw === undefined) return null;
  const parsed = reviewSnapshot.safeParse(raw);
  return parsed.success ? parsed.data : null;
};

// ---------------------------------------------------------------------- reads

function parseSort(sort: string | undefined): { column: repo.ItemSortColumn; dir: 'asc' | 'desc' } {
  if (!sort) return { column: 'state_changed_at', dir: 'desc' };
  const [field, dir] = sort.split(':');
  const column = field ? SORT_COLUMNS[field] : undefined;
  if (!column || (dir !== 'asc' && dir !== 'desc')) {
    throw new AppError(
      'REQUEST_SORT_FIELD_INVALID',
      { field: sort, allowed: Object.keys(SORT_COLUMNS).join(', ') },
      { fieldIssues: { sort: [{ code: 'OPTION_INVALID' }] } },
    );
  }
  return { column, dir };
}

/** The visibility part of every list filter: modules the caller can view, plus their own documents (T-1605 D6). */
function visibilityFilter(ctx: ReviewCtx): repo.ItemListFilter {
  return {
    modules: modulesWith(ctx, 'view'),
    ...(ownViewTypes(ctx).length ? { ownTypes: ownViewTypes(ctx), ownUserId: ctx.actor.userId } : {}),
  };
}

export async function listItems(ctx: ReviewCtx, q: ReviewItemListQuery): Promise<Paginated<ReviewItemSummaryView>> {
  assertReviewSide(ctx);
  const sort = parseSort(q.sort);
  const managing = await managingOf(ctx);
  const filter: repo.ItemListFilter = {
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
            viaType: ctx.via.scopeType as 'company' | 'ca_firm',
            viaId: ctx.via.scopeId,
            managingFirmId: managing?.caFirmId ?? null,
            roleIds: ctx.approver?.roleIds ?? [],
            isOwner: ctx.approver?.isOwner ?? false,
          },
        }
      : {}),
  };
  const { rows, total } = await repo.listItems(ctx.client, ctx.companyId, filter, sort, q.page, q.pageSize);
  return { data: await summariesOf(ctx, rows, managing), page: q.page, pageSize: q.pageSize, total, totalPages: Math.max(1, Math.ceil(total / q.pageSize)) };
}

export async function getItem(ctx: ReviewCtx, itemId: string): Promise<ReviewItemDetailView> {
  const item = await loadVisibleItem(ctx, itemId);
  const adapter = getReviewAdapter(item.documentType);
  const managing = await managingOf(ctx);
  const res = await settingsService.resolveReviewPolicy(ctx.client, ctx.companyId, item.documentType);
  const [summary] = await summariesOf(ctx, [item], managing);

  // D5: one adapter call each; nothing per line. A discarded draft's document is gone, so its last timeline snapshot stands in.
  let snapshot: ReviewSnapshot | null = null;
  let live = false;
  try {
    snapshot = (await adapter.load(ctx, item.documentId, { lock: false })).snapshot;
    live = true;
  } catch (err) {
    if (!(err instanceof AppError) || err.reason !== 'REVIEW_DOCUMENT_NOT_FOUND') throw err;
    snapshot = parseSnapshot(await repo.findLatestSnapshot(ctx.client, ctx.companyId, item.id));
  }

  const open = item.state === 'submitted' || item.state === 'draft' || item.state === 'returned';
  // The newest submission is the item's current content while submitted, so the one before it is "the last submission".
  const submitted = open ? await repo.listSubmittedSnapshots(ctx.client, ctx.companyId, item.id, 2) : [];
  const previousSnapshot = open ? parseSnapshot(submitted[item.state === 'submitted' ? 1 : 0]) : null;

  let validation: ReviewItemDetailView['validation'] = null;
  let voucherPreview: ReviewItemDetailView['voucherPreview'] = null;
  if (open && live) {
    const check = await adapter.validate(ctx, item.documentId);
    validation = {
      blocking: check.blocking.map((b) => ({ reason: b.reason, ...(b.params ? { params: b.params } : {}) })),
      warnings: check.warnings.map((w) => ({ reason: w.code, ...(w.params ? { params: w.params } : {}) })),
    };
    voucherPreview = await adapter.toVoucher(ctx, item.documentId);
  }

  return {
    item: summary!,
    snapshot,
    previousSnapshot,
    voucherPreview,
    validation,
    capabilities: capabilitiesOf(ctx, item, adapter, managing, directPostAllowedBy(res, ctx.via), live, await isOwn(ctx, adapter, item.documentId)),
    managingFirm: managing ? { id: managing.caFirmId, name: managing.caFirmName } : null,
  };
}

export async function listEvents(ctx: ReviewCtx, itemId: string): Promise<ReviewEventView[]> {
  const item = await loadVisibleItem(ctx, itemId);
  const rows = await repo.listEvents(ctx.client, ctx.companyId, item.id);
  const actor = await shapeActors(ctx, rows.map((r) => ({ userId: r.actorId, viaType: r.viaType, viaId: r.viaId })));
  return rows.map((r) => ({
    seq: r.seq,
    kind: r.kind as ReviewEventView['kind'],
    fromState: r.fromState as ReviewEventView['fromState'],
    toState: r.toState as ReviewEventView['toState'],
    itemVersion: r.itemVersion,
    actor: actor({ userId: r.actorId, viaType: r.viaType, viaId: r.viaId }),
    at: r.at,
    commentId: r.commentId,
    details: r.details,
    hasSnapshot: r.hasSnapshot,
  }));
}

export async function getEventSnapshots(ctx: ReviewCtx, itemId: string, seq: number): Promise<ReviewEventSnapshotsView> {
  const item = await loadVisibleItem(ctx, itemId);
  const found = await repo.findEventSnapshots(ctx.client, ctx.companyId, item.id, seq);
  if (!found) throw new AppError('REVIEW_ITEM_NOT_FOUND');
  return { seq, snapshot: parseSnapshot(found.snapshot), beforeSnapshot: parseSnapshot(found.beforeSnapshot) };
}

/** D6 — the voucher page asks this for a document that may never have been submitted. */
export async function getStatus(ctx: ReviewCtx, documentType: string, documentId: string): Promise<ReviewStatusView> {
  assertReviewSide(ctx);
  const adapter = getReviewAdapter(documentType);
  if (!has(ctx, `${adapter.module}.view`) && !(adapter.ownerKeys && has(ctx, adapter.ownerKeys.view) && (await isOwn(ctx, adapter, documentId)))) {
    throw new AppError('RBAC_PERMISSION_MISSING', { permission: `${adapter.module}.view` });
  }
  const item = await repo.findByDocument(ctx.client, ctx.companyId, documentType, documentId);
  const doc = item ? null : await adapter.load(ctx, documentId, { lock: false });
  const managing = await managingOf(ctx);
  const res = await settingsService.resolveReviewPolicy(ctx.client, ctx.companyId, documentType);
  // M20: a document that has never been submitted and falls under an approval rule cannot be posted directly.
  const ruled = doc !== null && (await approvalRuleFor(ctx, documentType, async () => doc.summary.amount)) !== null;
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
    capabilities: capabilitiesOf(ctx, item, adapter, managing, directPostAllowedBy(res, ctx.via) && !ruled, doc?.status === 'editable', await isOwn(ctx, adapter, documentId)),
  };
}

// ------------------------------------------------------------ T-1804 home

/** Whether the caller can author any reviewable document (own `.create`, or an adapter's own-document create key). */
export function canSubmitAny(ctx: ReviewCtx): boolean {
  if (REVIEW_DOCUMENT_TYPES.some((t) => t.reviewable && has(ctx, `${t.module}.create`))) return true;
  return listReviewAdapters().some((a) => a.ownerKeys && has(ctx, a.ownerKeys.create));
}

/**
 * T-1804 D3: the caller's own submissions through the same visibility filter as `GET /review/items?mine=submitted`,
 * so the counts match that list. `note` is the latest shared rejection comment, never an internal one.
 */
export async function submissionsSummary(ctx: ReviewCtx): Promise<ClientHomeSubmissions> {
  assertReviewSide(ctx);
  const base: repo.ItemListFilter = { ...visibilityFilter(ctx), submittedBy: ctx.actor.userId };
  const counts = await repo.countSubmissions(ctx.client, ctx.companyId, base);
  const { rows } = await repo.listItems(
    ctx.client,
    ctx.companyId,
    { ...base, states: ['returned'] },
    { column: 'state_changed_at', dir: 'desc' },
    1,
    CLIENT_HOME_LATEST_RETURNED_MAX,
  );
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

export interface SharedReviewActivity {
  at: string;
  event: 'returned' | 'approved' | 'reviewer_edited' | 'voided';
  actor: ReviewActor;
  itemId: string;
  documentId: string;
  documentType: string;
  label: string;
}

/** T-1804 D4: review events from the other side of the viewer, on items the caller may see, shaped for the viewer. */
export async function recentSharedEvents(ctx: ReviewCtx, viewerSide: 'client' | 'practice', days: number, limit: number): Promise<SharedReviewActivity[]> {
  assertReviewSide(ctx);
  const rows = await repo.recentSharedEvents(ctx.client, ctx.companyId, visibilityFilter(ctx), viewerSide, days, limit);
  const actor = await shapeActors(ctx, rows.map((r) => ({ userId: r.actorId, viaType: r.viaType, viaId: r.viaId })));
  return rows.map((r) => ({
    at: r.at,
    event: r.kind as SharedReviewActivity['event'],
    actor: actor({ userId: r.actorId, viaType: r.viaType, viaId: r.viaId }),
    itemId: r.itemId,
    documentId: r.documentId,
    documentType: r.documentType,
    label: r.label,
  }));
}
