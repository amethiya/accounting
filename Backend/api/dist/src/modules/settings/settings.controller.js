import * as service from './settings.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
/**
 * HTTP translation only (HANDOFF §3.1). The company always comes from the
 * request's session (`request.tenancy`), never from the client; a caller with
 * no company gets a typed 403 before any body is parsed. Copy of the
 * accounting guard, deliberately not imported from it.
 */
function settingsCtx(request) {
    if (!request.pg || !request.auth || !request.tenancy)
        throw new AppError('TENANCY_SCOPE_REQUIRED');
    if (request.tenancy.companyId === null)
        throw new AppError('TENANCY_COMPANY_REQUIRED');
    return {
        client: request.pg,
        companyId: request.tenancy.companyId,
        actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id },
    };
}
export async function companyGuard(request) {
    settingsCtx(request);
}
export async function getSettings(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.getSettings(settingsCtx(request)));
}
export async function getDocumentDefaults(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.getDocumentDefaultsView(settingsCtx(request)));
}
export async function putGeneral(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.putGeneral(settingsCtx(request), request.body));
}
export async function putDocumentDefaults(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.putDocumentDefaults(settingsCtx(request), request.body));
}
export async function putPrint(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.putPrint(settingsCtx(request), request.body));
}
export async function putReviewPolicy(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.putReviewPolicy(settingsCtx(request), request.body));
}
export async function putFeatures(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.putFeatures(settingsCtx(request), request.body));
}
//# sourceMappingURL=settings.controller.js.map