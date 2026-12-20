import * as publicFlow from './users.invitations.public.js';
import * as service from './users.invitations.service.js';
import * as members from './users.members.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_SECONDS } from '../../lib/tokens.js';
function requireCtx(request) {
    if (!request.pg || !request.auth || !request.tenancy)
        throw new AppError('TENANCY_SCOPE_REQUIRED');
    return { pg: request.pg, auth: request.auth, tenancy: request.tenancy };
}
function actorFrom(request) {
    return { ...(request.auth?.userId !== undefined ? { userId: request.auth.userId } : {}), ip: request.ip, requestId: request.id };
}
async function scopeOf(request, ctx) {
    const params = request.params;
    if ('firmId' in params)
        return members.resolveFirmScope(ctx.pg, ctx.auth.userId, ctx.tenancy, params.firmId);
    return members.resolveCompanyScope(ctx.tenancy, params.id);
}
export async function createInvitation(request, reply) {
    const ctx = requireCtx(request);
    const scope = await scopeOf(request, ctx);
    return reply.status(HTTP_STATUS.CREATED).send(await service.createInvitation(ctx.pg, scope, ctx.auth.userId, request.body, actorFrom(request)));
}
export async function listInvitations(request, reply) {
    const ctx = requireCtx(request);
    const scope = await scopeOf(request, ctx);
    return reply.status(HTTP_STATUS.OK).send(await service.listInvitations(ctx.pg, scope, request.query));
}
export async function resendInvitation(request, reply) {
    const ctx = requireCtx(request);
    const scope = await scopeOf(request, ctx);
    return reply.status(HTTP_STATUS.OK).send(await service.resendInvitation(ctx.pg, scope, ctx.auth.userId, request.params.invitationId, actorFrom(request)));
}
export async function revokeInvitation(request, reply) {
    const ctx = requireCtx(request);
    const scope = await scopeOf(request, ctx);
    return reply.status(HTTP_STATUS.OK).send(await service.revokeInvitation(ctx.pg, scope, ctx.auth.userId, request.params.invitationId, actorFrom(request)));
}
// ------------------------------------------------------------- public
function metaOf(request) {
    return { userAgent: request.headers['user-agent'] ?? null, ipAddress: request.ip, requestId: request.id };
}
export async function lookupInvitation(request, reply) {
    return reply.status(HTTP_STATUS.OK).send(await publicFlow.lookupInvitation(request.body.token));
}
export async function acceptInvitation(request, reply) {
    const result = await publicFlow.acceptInvitation(request.body, metaOf(request));
    const accessToken = await reply.jwtSign(result.accessTokenPayload, { expiresIn: ACCESS_TOKEN_TTL_SECONDS });
    // The same shape as /auth/login; `defaultScope` is the invited scope.
    return reply.status(HTTP_STATUS.OK).send({
        accessToken,
        accessTokenExpiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
        refreshToken: result.refreshToken,
        refreshTokenExpiresInSeconds: REFRESH_TOKEN_TTL_SECONDS,
        user: result.user,
        defaultScope: result.defaultScope,
        permissions: result.permissions,
    });
}
//# sourceMappingURL=users.invitations.controller.js.map