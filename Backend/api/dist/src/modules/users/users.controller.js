import * as service from './users.members.service.js';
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
async function scopeOf(request, ctx) {
    const params = request.params;
    if ('firmId' in params)
        return service.resolveFirmScope(ctx.pg, ctx.auth.userId, ctx.tenancy, params.firmId);
    return service.resolveCompanyScope(ctx.tenancy, params.id);
}
export async function listMembers(request, reply) {
    const ctx = requireCtx(request);
    const scope = await scopeOf(request, ctx);
    return reply.status(HTTP_STATUS.OK).send(await service.listMembers(ctx.pg, scope, ctx.auth.userId, request.query));
}
export async function getMember(request, reply) {
    const ctx = requireCtx(request);
    const scope = await scopeOf(request, ctx);
    return reply.status(HTTP_STATUS.OK).send(await service.getMember(ctx.pg, scope, ctx.auth.userId, request.params.userId));
}
export async function listAssignableRoles(request, reply) {
    const ctx = requireCtx(request);
    const scope = await scopeOf(request, ctx);
    return reply.status(HTTP_STATUS.OK).send(await service.listAssignableRoles(ctx.pg, scope, ctx.auth.userId));
}
export async function setMemberRoles(request, reply) {
    const ctx = requireCtx(request);
    const scope = await scopeOf(request, ctx);
    const result = await service.setMemberRoles(ctx.pg, scope, ctx.auth.userId, request.params.userId, request.body, actorFrom(request));
    return reply.status(HTTP_STATUS.OK).send(result);
}
export async function deactivateMember(request, reply) {
    const ctx = requireCtx(request);
    const scope = await scopeOf(request, ctx);
    const result = await service.deactivateMember(ctx.pg, scope, ctx.auth.userId, request.params.userId, actorFrom(request));
    return reply.status(HTTP_STATUS.OK).send(result);
}
export async function reactivateMember(request, reply) {
    const ctx = requireCtx(request);
    const scope = await scopeOf(request, ctx);
    const result = await service.reactivateMember(ctx.pg, scope, ctx.auth.userId, request.params.userId, request.body, actorFrom(request));
    return reply.status(HTTP_STATUS.OK).send(result);
}
//# sourceMappingURL=users.controller.js.map