import { idempotencyKeyHeader } from '@books/shared';
import { createHash } from 'node:crypto';
import * as reports from './accounting.reports.service.js';
import * as review from './accounting.review.js';
import * as service from './accounting.service.js';
import { assertNotOwnedBySource } from './accounting.sources.js';
import { permissionScopeOf } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { PROFIT_FIGURE_KEYS } from '../../db/seeds/permission-matrix.js';
import * as rbacService from '../rbac/rbac.service.js';
import * as reviewService from '../review/review.service.js';
/** The company guard: a platform caller with no `X-Company-Id` must never reach a voucher query. */
export function requireCompanyScope(request) {
    if (!request.pg || !request.auth || !request.tenancy) {
        throw new AppError('TENANCY_SCOPE_REQUIRED');
    }
    if (request.tenancy.companyId === null) {
        throw new AppError('TENANCY_COMPANY_REQUIRED');
    }
    return { pg: request.pg, auth: request.auth, tenancy: request.tenancy, companyId: request.tenancy.companyId };
}
export async function companyGuard(request) {
    requireCompanyScope(request);
}
function accountingCtx(request) {
    const rc = requireCompanyScope(request);
    return {
        rc,
        ctx: { client: rc.pg, companyId: rc.companyId, actor: { userId: rc.auth.userId, ip: request.ip, requestId: request.id } },
    };
}
/**
 * A second key on top of the route's own (T-0802 D2). Resolved against the
 * admitting assignment's set (T-0601 D4), fail-closed: a missing key denies.
 */
async function requireKey(rc, key) {
    const scope = permissionScopeOf(rc.tenancy);
    const effective = await rbacService.getEffectivePermissions(rc.auth.userId, scope.scopeType, scope.scopeId);
    if (!effective.includes(key))
        throw new AppError('RBAC_PERMISSION_MISSING', { permission: key });
}
/** Profit figures (HANDOFF 5.3, Q-RPT-01 A): the same key pair the reports access table applies to the profit reports. */
async function requireProfitFigureKeys(rc) {
    for (const key of PROFIT_FIGURE_KEYS)
        await requireKey(rc, key);
}
/** The review engine's context (T-1001): resolves the caller's permissions against the ADMITTING assignment. */
async function reviewCtxOf(request, rc) {
    return reviewService.buildReviewCtx({
        client: rc.pg,
        companyId: rc.companyId,
        userId: rc.auth.userId,
        ip: request.ip,
        requestId: request.id,
        tenancy: rc.tenancy,
    });
}
/** What the policy gates (T-1002 D3/D4) need: the company and the admitting assignment. */
function policyCtxOf(rc) {
    return { client: rc.pg, companyId: rc.companyId, via: rc.tenancy.via };
}
// ------------------------------------------------------------ idempotency
function idempotencyKeyOf(request) {
    const raw = request.headers['idempotency-key'];
    const parsed = idempotencyKeyHeader.safeParse(typeof raw === 'string' ? raw : undefined);
    if (!parsed.success) {
        throw new AppError('ACCOUNTING_IDEMPOTENCY_KEY_REQUIRED', undefined, {
            fieldIssues: { 'idempotency-key': [{ code: raw === undefined ? 'REQUIRED' : 'FORMAT_INVALID' }] },
        });
    }
    return parsed.data;
}
function canonical(value) {
    if (Array.isArray(value))
        return `[${value.map(canonical).join(',')}]`;
    if (value !== null && typeof value === 'object') {
        const entries = Object.entries(value)
            .filter(([, v]) => v !== undefined)
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
    }
    return JSON.stringify(value) ?? 'null';
}
/** The request hash covers the canonicalised body (D9), so the same key with different content is a mismatch. */
function requestHash(body) {
    return createHash('sha256').update(canonical(body)).digest('hex');
}
function inputOf(body) {
    return {
        type: body.type,
        date: body.date,
        narration: body.narration ?? null,
        reference: body.reference ?? null,
        referenceDate: body.referenceDate ?? null,
        lines: body.lines.map((l) => ({
            ledgerId: l.ledgerId,
            debit: l.debit,
            credit: l.credit,
            narration: l.narration ?? null,
            projectId: l.projectId ?? null,
            costCentreId: l.costCentreId ?? null,
        })),
    };
}
// ----------------------------------------------------------------- vouchers
export async function listVouchers(request, reply) {
    const { ctx } = accountingCtx(request);
    await reply.status(HTTP_STATUS.OK).send(await reports.listVouchers(ctx, request.query));
}
export async function getVoucher(request, reply) {
    const { ctx } = accountingCtx(request);
    await reply.status(HTTP_STATUS.OK).send(await reports.getVoucherView(ctx, request.params.id));
}
export async function getHistory(request, reply) {
    const { ctx } = accountingCtx(request);
    await reply.status(HTTP_STATUS.OK).send(await reports.getHistoryView(ctx, request.params.id));
}
/** `accounting.create`; `post: true` also needs `accounting.approve` (D2). Draft or post, both idempotent. */
export async function createVoucher(request, reply) {
    const { rc, ctx } = accountingCtx(request);
    const body = request.body;
    if (body.post) {
        await requireKey(rc, 'accounting.approve');
        // T-1002 D3: no direct post while review is required (a firm-admitted approver may).
        await review.assertDirectPostAllowed(policyCtxOf(rc));
    }
    const key = idempotencyKeyOf(request);
    const { post: _post, ...rest } = body;
    const input = { ...inputOf(rest), idempotency: { key, requestHash: requestHash(body) } };
    const result = body.post
        ? await service.postVoucherTracked(ctx, input, { approvedBy: rc.auth.userId })
        : await service.createDraftVoucherTracked(ctx, input);
    await reply
        .status(result.replayed ? HTTP_STATUS.OK : HTTP_STATUS.CREATED)
        .send(await reports.writeView(ctx, result.voucher));
}
/**
 * `accounting.edit` for a draft; editing a POSTED voucher also needs
 * `accounting.approve` (Q-ACC-20 A). The status is read first, in the same
 * transaction, only to choose the permission and the engine call.
 */
export async function updateVoucher(request, reply) {
    const { rc, ctx } = accountingCtx(request);
    const { id } = request.params;
    const body = request.body;
    const head = await reports.getVoucherHead(ctx, id);
    // D10: a source-owned voucher, draft or posted, is edited only in its owning module.
    assertNotOwnedBySource(head.sourceType, undefined);
    const input = inputOf({ ...body, type: head.type });
    let voucher;
    if (head.status === 'posted') {
        await requireKey(rc, 'accounting.approve');
        // T-1002 D4: under practice review only the managing firm changes a posted entry.
        await review.assertPostedChangeAllowed(policyCtxOf(rc));
        voucher = await service.editPostedVoucher(ctx, id, input, {
            expectedVersion: body.expectedVersion,
            ...(body.reason !== undefined ? { reason: body.reason } : {}),
        });
    }
    else {
        voucher = await review.updateDraft(await reviewCtxOf(request, rc), id, input, body.expectedVersion);
    }
    await reply.status(HTTP_STATUS.OK).send(await reports.writeView(ctx, voucher));
}
export async function postDraft(request, reply) {
    const { rc, ctx } = accountingCtx(request);
    const { id } = request.params;
    const { expectedVersion } = request.body;
    // T-1002 D5/D3: a draft under review posts only through `/review/items/:id/approve`; otherwise the direct-post gate applies.
    await review.assertNotUnderReview(await reviewCtxOf(request, rc), id);
    await review.assertDirectPostAllowed(policyCtxOf(rc));
    const voucher = await service.postDraftVoucher(ctx, id, { expectedVersion, approvedBy: rc.auth.userId });
    await reply.status(HTTP_STATUS.OK).send(await reports.writeView(ctx, voucher));
}
export async function discardDraft(request, reply) {
    const { rc, ctx } = accountingCtx(request);
    const { id } = request.params;
    const { expectedVersion } = request.body;
    await review.assertNotUnderReview(await reviewCtxOf(request, rc), id);
    const voucher = await service.discardDraftVoucher(ctx, id, expectedVersion);
    await reply.status(HTTP_STATUS.OK).send(await reports.writeView(ctx, voucher));
}
export async function voidVoucher(request, reply) {
    const { rc, ctx } = accountingCtx(request);
    const { id } = request.params;
    const body = request.body;
    const head = await reports.getVoucherHead(ctx, id);
    // T-1002 D4: only a MANUAL posted voucher is practice-controlled; a source-owned one is refused by the engine.
    const manualPosted = head.status === 'posted' && head.sourceType === null;
    if (manualPosted)
        await review.assertPostedChangeAllowed(policyCtxOf(rc));
    const voucher = await service.voidVoucher(ctx, id, { expectedVersion: body.expectedVersion, reason: body.reason });
    if (manualPosted)
        await review.afterVoid(await reviewCtxOf(request, rc), id, body.reason);
    await reply.status(HTTP_STATUS.OK).send(await reports.writeView(ctx, voucher));
}
export async function reverseVoucher(request, reply) {
    const { rc, ctx } = accountingCtx(request);
    const { id } = request.params;
    const body = request.body;
    const key = idempotencyKeyOf(request);
    const head = await reports.getVoucherHead(ctx, id);
    if (head.status === 'posted' && head.sourceType === null)
        await review.assertPostedChangeAllowed(policyCtxOf(rc));
    const result = await service.reverseVoucherTracked(ctx, id, {
        expectedVersion: body.expectedVersion,
        date: body.date,
        ...(body.narration ? { narration: body.narration } : {}),
        idempotency: { key, requestHash: requestHash({ id, ...body }) },
    });
    await reply
        .status(result.replayed ? HTTP_STATUS.OK : HTTP_STATUS.CREATED)
        .send(await reports.writeView(ctx, result.voucher));
}
// ---------------------------------------------------------------- settings
export async function listFinancialYears(request, reply) {
    const { ctx } = accountingCtx(request);
    await reply.status(HTTP_STATUS.OK).send(await reports.listFinancialYears(ctx));
}
export async function getSettings(request, reply) {
    const { ctx } = accountingCtx(request);
    await reply.status(HTTP_STATUS.OK).send(await reports.getSettingsView(ctx));
}
export async function setBooksStart(request, reply) {
    const { ctx } = accountingCtx(request);
    await service.setBooksStart(ctx, request.body.booksStartDate);
    await reply.status(HTTP_STATUS.OK).send(await reports.getSettingsView(ctx));
}
/** The route is the only guard on `locked_through` (no DB guard): `accounting.approve`, both directions. */
export async function setPeriodLock(request, reply) {
    const { ctx } = accountingCtx(request);
    await service.setPeriodLock(ctx, request.body);
    await reply.status(HTTP_STATUS.OK).send(await reports.getSettingsView(ctx));
}
// ------------------------------------------------------------------- books
export async function getDayBook(request, reply) {
    const { ctx } = accountingCtx(request);
    await reply.status(HTTP_STATUS.OK).send(await reports.dayBook(ctx, request.query));
}
export async function getLedgerStatement(request, reply) {
    const { rc, ctx } = accountingCtx(request);
    await requireProfitFigureKeys(rc);
    const { ledgerId } = request.params;
    await reply.status(HTTP_STATUS.OK).send(await reports.ledgerStatement(ctx, ledgerId, request.query));
}
export async function getLedgerBalances(request, reply) {
    const { rc, ctx } = accountingCtx(request);
    await requireProfitFigureKeys(rc);
    await reply.status(HTTP_STATUS.OK).send(await reports.ledgerBalances(ctx, request.query));
}
export async function getTrialBalance(request, reply) {
    const { rc, ctx } = accountingCtx(request);
    await requireProfitFigureKeys(rc);
    await reply.status(HTTP_STATUS.OK).send(await reports.trialBalance(ctx, request.query));
}
//# sourceMappingURL=accounting.controller.js.map