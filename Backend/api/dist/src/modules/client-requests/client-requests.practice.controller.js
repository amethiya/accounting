import * as service from './client-requests.practice.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
/**
 * HTTP translation only (HANDOFF section 3.1). The firm comes from the verified `X-Scope: ca_firm:<id>`
 * (`request.tenancy`), never from the client; any other scope gets a typed 403 before the query is parsed.
 */
async function ctxOf(request) {
    if (!request.pg || !request.auth || !request.tenancy)
        throw new AppError('TENANCY_SCOPE_REQUIRED');
    return service.buildCtx({ client: request.pg, userId: request.auth.userId, tenancy: request.tenancy });
}
export async function firmGuard(request) {
    if (!request.pg || !request.auth || !request.tenancy)
        throw new AppError('TENANCY_SCOPE_REQUIRED');
    if (request.tenancy.scopeType !== 'ca_firm' || request.tenancy.caFirmId === null)
        throw new AppError('TENANCY_SCOPE_REQUIRED');
}
export async function list(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.list(await ctxOf(request), request.query));
}
export async function summary(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.summary(await ctxOf(request)));
}
export async function clients(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.clients(await ctxOf(request)));
}
//# sourceMappingURL=client-requests.practice.controller.js.map