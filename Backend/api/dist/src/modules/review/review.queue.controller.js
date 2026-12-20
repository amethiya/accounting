import * as queue from './review.queue.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
/**
 * HTTP translation only (HANDOFF §3.1). The firm comes from the verified
 * `X-Scope: ca_firm:<id>` (`request.tenancy`), never from the client; any
 * other scope gets a typed 403 before the query is parsed.
 */
async function queueCtx(request) {
    if (!request.pg || !request.auth || !request.tenancy)
        throw new AppError('TENANCY_SCOPE_REQUIRED');
    return queue.buildQueueCtx({ client: request.pg, userId: request.auth.userId, tenancy: request.tenancy, ip: request.ip, requestId: request.id });
}
export async function firmGuard(request) {
    if (!request.pg || !request.auth || !request.tenancy)
        throw new AppError('TENANCY_SCOPE_REQUIRED');
    if (request.tenancy.scopeType !== 'ca_firm' || request.tenancy.caFirmId === null)
        throw new AppError('TENANCY_SCOPE_REQUIRED');
}
export async function list(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await queue.listQueue(await queueCtx(request), request.query));
}
export async function summary(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await queue.getSummary(await queueCtx(request), request.query));
}
export async function clients(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await queue.listClients(await queueCtx(request), request.query));
}
export async function getSettings(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await queue.getSettings(await queueCtx(request)));
}
export async function putSettings(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await queue.updateSettings(await queueCtx(request), request.body));
}
//# sourceMappingURL=review.queue.controller.js.map