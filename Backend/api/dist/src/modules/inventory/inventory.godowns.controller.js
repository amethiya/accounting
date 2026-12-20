import * as godowns from './inventory.godowns.service.js';
import { callerPermissions } from '../../common/caller-permissions.js';
import { HTTP_STATUS } from '../../common/http.js';
import { canSeeCost } from '../../common/value-visibility.js';
import { requireCompanyScope } from '../masters/masters.controller.js';
/**
 * HTTP translation for godowns (T-1203). No business rule lives here; the one decision taken is
 * whether the caller may see the godown's stock value (T-1201 D14, the admitting assignment).
 */
export async function companyGuard(request) {
    requireCompanyScope(request);
}
export function inventoryCtx(request) {
    const rc = requireCompanyScope(request);
    return { client: rc.pg, companyId: rc.companyId, actor: { userId: rc.auth.userId, ip: request.ip, requestId: request.id } };
}
export async function list(request, reply) {
    return reply.status(HTTP_STATUS.OK).send(await godowns.listGodowns(inventoryCtx(request), request.query));
}
export async function get(request, reply) {
    const { id } = request.params;
    const valuesVisible = canSeeCost(await callerPermissions(request));
    return reply.status(HTTP_STATUS.OK).send(await godowns.getGodown(inventoryCtx(request), id, valuesVisible));
}
export async function create(request, reply) {
    return reply.status(HTTP_STATUS.CREATED).send(await godowns.createGodown(inventoryCtx(request), request.body));
}
export async function update(request, reply) {
    const { id } = request.params;
    return reply.status(HTTP_STATUS.OK).send(await godowns.updateGodown(inventoryCtx(request), id, request.body));
}
export async function setStatus(request, reply) {
    const { id } = request.params;
    const { status } = request.body;
    return reply.status(HTTP_STATUS.OK).send(await godowns.setGodownStatus(inventoryCtx(request), id, status));
}
export async function makeDefault(request, reply) {
    const { id } = request.params;
    return reply.status(HTTP_STATUS.OK).send(await godowns.makeDefault(inventoryCtx(request), id));
}
//# sourceMappingURL=inventory.godowns.controller.js.map