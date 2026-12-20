import * as service from './tenancy.engagements.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
function requireCtx(request) {
    if (!request.pg || !request.auth || !request.tenancy)
        throw new AppError('TENANCY_SCOPE_REQUIRED');
    return { pg: request.pg, auth: request.auth, tenancy: request.tenancy };
}
function actorFrom(request) {
    return {
        ...(request.auth?.userId !== undefined ? { userId: request.auth.userId } : {}),
        ip: request.ip,
        requestId: request.id,
    };
}
export async function listFirmClients(request, reply) {
    const { pg, auth, tenancy } = requireCtx(request);
    return reply.status(HTTP_STATUS.OK).send(await service.listFirmClients(pg, auth.userId, tenancy, request.params.firmId, request.query));
}
export async function createClient(request, reply) {
    const { pg, auth, tenancy } = requireCtx(request);
    const result = await service.createClient(pg, auth.userId, tenancy, request.params.firmId, request.body, actorFrom(request));
    return reply.status(HTTP_STATUS.CREATED).send(result);
}
export async function linkClient(request, reply) {
    const { pg, auth, tenancy } = requireCtx(request);
    const { engagement, created } = await service.linkClient(pg, auth.userId, tenancy, request.params.firmId, request.body, actorFrom(request));
    return reply.status(created ? HTTP_STATUS.CREATED : HTTP_STATUS.OK).send(engagement);
}
export async function endEngagement(request, reply) {
    const { pg, auth, tenancy } = requireCtx(request);
    const { firmId, engagementId } = request.params;
    return reply.status(HTTP_STATUS.OK).send(await service.endEngagement(pg, auth.userId, tenancy, firmId, engagementId, actorFrom(request)));
}
export async function setEngagementStaff(request, reply) {
    const { pg, auth, tenancy } = requireCtx(request);
    const { firmId, engagementId } = request.params;
    return reply
        .status(HTTP_STATUS.OK)
        .send(await service.setEngagementStaff(pg, auth.userId, tenancy, firmId, engagementId, request.body, actorFrom(request)));
}
export async function listAccess(request, reply) {
    const { pg, tenancy } = requireCtx(request);
    return reply.status(HTTP_STATUS.OK).send(await service.listAccess(pg, tenancy, request.params.id, request.query));
}
export async function revokeAccess(request, reply) {
    const { pg, auth, tenancy } = requireCtx(request);
    return reply
        .status(HTTP_STATUS.OK)
        .send(await service.revokeAccess(pg, auth.userId, tenancy, request.params.id, request.params.engagementId, actorFrom(request)));
}
export async function restoreAccess(request, reply) {
    const { pg, auth, tenancy } = requireCtx(request);
    return reply
        .status(HTTP_STATUS.OK)
        .send(await service.restoreAccess(pg, auth.userId, tenancy, request.params.id, request.params.engagementId, actorFrom(request)));
}
//# sourceMappingURL=tenancy.engagements.controller.js.map