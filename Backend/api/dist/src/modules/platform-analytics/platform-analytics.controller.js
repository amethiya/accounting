import * as service from './platform-analytics.service.js';
import { callerPermissions } from '../../common/caller-permissions.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
/** Platform scope sees everything; partner scope only its own partner (id from the session, never the client); else 403. */
function scopeOf(request) {
    if (!request.pg || !request.auth || !request.tenancy)
        throw new AppError('TENANCY_SCOPE_REQUIRED');
    const t = request.tenancy;
    if (t.scopeType === 'platform')
        return { kind: 'platform', partnerId: null };
    if (t.scopeType === 'partner' && t.scopeId)
        return { kind: 'partner', partnerId: t.scopeId };
    throw new AppError('TENANCY_SCOPE_FORBIDDEN');
}
export async function getOverview(request, reply) {
    const scope = scopeOf(request);
    await reply.status(HTTP_STATUS.OK).send(await service.getOverview(request.pg, scope));
}
export async function getTrends(request, reply) {
    const scope = scopeOf(request);
    // Activity series: platform scope AND audit.view (the audit_log RLS policy does not admit partner scope).
    const includeActivity = scope.kind === 'platform' && (await callerPermissions(request)).has('audit.view');
    await reply.status(HTTP_STATUS.OK).send(await service.getTrends(request.pg, scope, request.query.window, includeActivity));
}
//# sourceMappingURL=platform-analytics.controller.js.map