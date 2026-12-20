import { AppError } from '../../common/errors.js';
/**
 * The company guard — T-0301's primary control against a platform-scoped
 * caller with no `X-Company-Id` reading every tenant's masters through
 * `app_is_platform_scope()`. Runs before any query, on all 40 routes: wired
 * as a `preValidation` hook (not `preHandler`) on each of the five route
 * registrations in `masters.resource.ts`, so it runs before Zod validates
 * the request body — a malformed body from a company-less caller still gets
 * `403 COMPANY_REQUIRED`, never `400`. Each handler also calls it directly to
 * obtain the typed `RequestCtx`.
 */
export function requireCompanyScope(request) {
    if (!request.pg || !request.auth || !request.tenancy) {
        throw new AppError('TENANCY_SCOPE_REQUIRED');
    }
    if (request.tenancy.companyId === null) {
        throw new AppError('TENANCY_COMPANY_REQUIRED');
    }
    return { pg: request.pg, auth: request.auth, tenancy: request.tenancy, companyId: request.tenancy.companyId };
}
export function actorFrom(request) {
    return {
        ...(request.auth?.userId !== undefined ? { userId: request.auth.userId } : {}),
        ip: request.ip,
        requestId: request.id,
    };
}
//# sourceMappingURL=masters.controller.js.map