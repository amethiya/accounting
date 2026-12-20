import { idempotencyOf } from './banking.documents.controller.js';
import * as sales from './banking.sales-receipts.service.js';
import { bankingCtxOf } from './banking.settlements.controller.js';
import { HTTP_STATUS } from '../../common/http.js';
export async function defaults(request, reply) {
    const ctx = await bankingCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await sales.getDefaults(ctx));
}
export async function openInvoices(request, reply) {
    const ctx = await bankingCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await sales.getOpenInvoices(ctx, request.query.partyId));
}
export async function list(request, reply) {
    const ctx = await bankingCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await sales.list(ctx, request.query));
}
export async function get(request, reply) {
    const ctx = await bankingCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await sales.getDetail(ctx, request.params.id));
}
export async function create(request, reply) {
    const ctx = await bankingCtxOf(request);
    const { replayed, ...result } = await sales.create(ctx, request.body, idempotencyOf(request));
    await reply.status(replayed ? HTTP_STATUS.OK : HTTP_STATUS.CREATED).send(result);
}
export async function update(request, reply) {
    const ctx = await bankingCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await sales.update(ctx, request.params.id, request.body));
}
export async function discard(request, reply) {
    const ctx = await bankingCtxOf(request);
    const document = await sales.discard(ctx, request.params.id, request.body.expectedVersion);
    await reply.status(HTTP_STATUS.OK).send({ document });
}
//# sourceMappingURL=banking.sales-receipts.controller.js.map