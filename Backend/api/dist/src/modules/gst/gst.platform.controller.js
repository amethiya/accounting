import * as rules from './gst.rules.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
/** Platform-scope callers only (T-1901 D8): a company or partner scope holding `settings.view` gets 403. */
function platformCtx(request) {
    if (!request.pg || !request.auth || !request.tenancy)
        throw new AppError('TENANCY_SCOPE_REQUIRED');
    if (request.tenancy.scopeType !== 'platform')
        throw new AppError('TENANCY_SCOPE_FORBIDDEN');
    return { client: request.pg, actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id } };
}
export async function getRules(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await rules.listRules(platformCtx(request).client));
}
export async function postRule(request, reply) {
    await reply.status(HTTP_STATUS.CREATED).send(await rules.addRule(platformCtx(request), request.body));
}
export async function getUqcCodes(request, reply) {
    await reply.status(HTTP_STATUS.OK).send({ items: await rules.listUqcCodes(platformCtx(request).client) });
}
//# sourceMappingURL=gst.platform.controller.js.map