import * as service from './client-requests.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
/**
 * HTTP translation only (HANDOFF section 3.1). The company always comes from the request's session
 * (`request.tenancy`), never from the client; a caller with no company gets a typed 403 before any body is parsed.
 * Each route declares its `tasks.*` key; the service re-checks it against the admitting assignment's set.
 */
async function ctxOf(request) {
    if (!request.pg || !request.auth || !request.tenancy)
        throw new AppError('TENANCY_SCOPE_REQUIRED');
    if (request.tenancy.companyId === null)
        throw new AppError('TENANCY_COMPANY_REQUIRED');
    return service.buildCtx({
        client: request.pg,
        companyId: request.tenancy.companyId,
        userId: request.auth.userId,
        ip: request.ip,
        requestId: request.id,
        tenancy: request.tenancy,
    });
}
export async function companyGuard(request) {
    if (!request.pg || !request.auth || !request.tenancy)
        throw new AppError('TENANCY_SCOPE_REQUIRED');
    if (request.tenancy.companyId === null)
        throw new AppError('TENANCY_COMPANY_REQUIRED');
}
const idOf = (request) => request.params.id;
export async function list(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.list(await ctxOf(request), request.query));
}
export async function counts(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.counts(await ctxOf(request)));
}
export async function get(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.get(await ctxOf(request), idOf(request)));
}
export async function create(request, reply) {
    await reply.status(HTTP_STATUS.CREATED).send(await service.create(await ctxOf(request), request.body));
}
export async function update(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.update(await ctxOf(request), idOf(request), request.body));
}
export async function postMessage(request, reply) {
    await reply.status(HTTP_STATUS.CREATED).send(await service.reply(await ctxOf(request), idOf(request), request.body));
}
export async function resolve(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.resolve(await ctxOf(request), idOf(request), request.body));
}
export async function cancel(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.cancel(await ctxOf(request), idOf(request), request.body));
}
export async function reopen(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.reopen(await ctxOf(request), idOf(request), request.body));
}
//# sourceMappingURL=client-requests.controller.js.map