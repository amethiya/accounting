import * as service from './reports.service.js';
import { permissionScopeOf } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as rbacService from '../rbac/rbac.service.js';
/**
 * HTTP translation only. The caller's permissions are resolved against the ADMITTING assignment (T-0601 D4),
 * fail-closed. No route takes a company id from the client: it comes from the verified tenancy context.
 */
export function scoped(request) {
    if (!request.pg || !request.auth || !request.tenancy)
        throw new AppError('TENANCY_SCOPE_REQUIRED');
    if (request.tenancy.companyId === null)
        throw new AppError('TENANCY_COMPANY_REQUIRED');
    return {
        auth: request.auth,
        tenancy: request.tenancy,
        ctx: {
            client: request.pg,
            companyId: request.tenancy.companyId,
            actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id },
            via: request.tenancy.via,
        },
    };
}
export async function callerOf(auth, tenancy) {
    const scope = permissionScopeOf(tenancy);
    const keys = await rbacService.getEffectivePermissions(auth.userId, scope.scopeType, scope.scopeId);
    return { userId: auth.userId, permissions: new Set(keys) };
}
export async function companyGuard(request) {
    scoped(request);
}
export async function getCatalog(request, reply) {
    const { auth, tenancy, ctx } = scoped(request);
    await reply.status(HTTP_STATUS.OK).send(await service.catalog(ctx, await callerOf(auth, tenancy)));
}
export async function putFavourite(request, reply) {
    const { auth, tenancy, ctx } = scoped(request);
    await service.addFavourite(ctx, await callerOf(auth, tenancy), request.params.key);
    await reply.status(HTTP_STATUS.NO_CONTENT).send();
}
export async function deleteFavourite(request, reply) {
    const { auth, tenancy, ctx } = scoped(request);
    await service.removeFavourite(ctx, await callerOf(auth, tenancy), request.params.key);
    await reply.status(HTTP_STATUS.NO_CONTENT).send();
}
/** `GET /reports/<key>`: the query was validated by the route's Zod schema; access is checked in the service. */
export function makeRunHandler(key) {
    return async function handler(request, reply) {
        const { auth, tenancy, ctx } = scoped(request);
        await reply.status(HTTP_STATUS.OK).send(await service.runReport(ctx, await callerOf(auth, tenancy), key, request.query));
    };
}
//# sourceMappingURL=reports.controller.js.map