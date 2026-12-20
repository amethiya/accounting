import * as service from './banking.cheques.service.js';
import { policyCtxOf } from './banking.documents.controller.js';
import { bankingCtxOf } from './banking.settlements.controller.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';
export async function list(request, reply) {
    const ctx = await bankingCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await service.list(ctx, request.query));
}
export async function markPresented(request, reply) {
    const ctx = await bankingCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await service.markPresented(ctx, request.params.documentId, request.body));
}
/** Bounce is a books change: the posted-change gate applies for the cheque's own document type (D4). */
async function gate(ctx, documentId) {
    const docType = await service.documentTypeOf(ctx, documentId);
    await reviewService.assertPostedChangeAllowed(policyCtxOf(ctx), docType);
}
export async function previewBounce(request, reply) {
    const ctx = await bankingCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await service.previewBounce(ctx, request.params.documentId, request.body));
}
export async function bounce(request, reply) {
    const ctx = await bankingCtxOf(request);
    const { documentId } = request.params;
    const body = request.body;
    if (body.confirmed !== true)
        throw new AppError('REVIEW_NOT_CONFIRMED');
    await gate(ctx, documentId);
    await reply.status(HTTP_STATUS.OK).send(await service.bounce(ctx, documentId, body));
}
//# sourceMappingURL=banking.cheques.controller.js.map