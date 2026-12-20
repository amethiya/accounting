import { policyCtxOf } from './banking.documents.controller.js';
import * as docService from './banking.documents.service.js';
import * as service from './banking.reconciliation.service.js';
import { bankingCtxOf } from './banking.settlements.controller.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';
export async function accounts(request, reply) {
    const ctx = await bankingCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await service.listAccounts(ctx));
}
export async function workspace(request, reply) {
    const ctx = await bankingCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await service.getWorkspace(ctx, request.params.bankAccountId, request.query));
}
export async function brs(request, reply) {
    const ctx = await bankingCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await service.getBrs(ctx, request.params.bankAccountId, request.query.asOf));
}
export async function autoMatchPreview(request, reply) {
    const ctx = await bankingCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await service.previewAutoMatch(ctx, request.params.bankAccountId, request.body.asOf));
}
/** `banking.create`; `post: true` also needs `banking.approve`, the direct-post gate and `confirmed: true` (T-1603 D4). */
export async function entryFromLine(request, reply) {
    const ctx = await bankingCtxOf(request);
    const { bankAccountId, txnId } = request.params;
    const { post: shouldPost, confirmed, ...body } = request.body;
    if (shouldPost) {
        reviewService.requireKey(ctx, 'banking.approve');
        // The document type follows the line's direction; both types have the same direct-post gate, checked again below once it is known.
        if (confirmed !== true)
            throw new AppError('REVIEW_NOT_CONFIRMED');
    }
    const created = await service.createEntryFromLine(ctx, bankAccountId, txnId, body);
    let warnings;
    if (shouldPost) {
        await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), created.docType);
        warnings = (await docService.post(ctx, created.docType, created.id, { expectedVersion: 1 })).warnings;
    }
    const document = await docService.getDetail(ctx, created.id, created.docType);
    await reply.status(HTTP_STATUS.CREATED).send({ document, warnings: warnings ?? document.issues.warnings });
}
export async function autoMatchConfirm(request, reply) {
    const ctx = await bankingCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await service.confirmAutoMatch(ctx, request.params.bankAccountId, request.body));
}
export async function createMatch(request, reply) {
    const ctx = await bankingCtxOf(request);
    await reply.status(HTTP_STATUS.CREATED).send(await service.createManualMatch(ctx, request.params.bankAccountId, request.body));
}
export async function undoMatch(request, reply) {
    const ctx = await bankingCtxOf(request);
    const { bankAccountId, matchId } = request.params;
    await reply.status(HTTP_STATUS.OK).send(await service.undoMatch(ctx, bankAccountId, matchId, request.body?.reason));
}
//# sourceMappingURL=banking.reconciliation.controller.js.map