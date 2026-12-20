import * as inventoryItems from './inventory.items.service.js';
import { HTTP_STATUS } from '../../common/http.js';
import { actorFrom, requireCompanyScope } from '../masters/masters.controller.js';
import { assertItemRateWriteAllowed, presentItemForRequest } from '../masters/masters.items.controller.js';
export async function companyGuard(request) {
    requireCompanyScope(request);
}
export async function createItem(request, reply) {
    const ctx = requireCompanyScope(request);
    await assertItemRateWriteAllowed(request, request.body);
    const row = await inventoryItems.createStockItem(ctx.pg, ctx.companyId, request.body, actorFrom(request));
    return reply.status(HTTP_STATUS.CREATED).send(await presentItemForRequest(request, row));
}
export async function updateItem(request, reply) {
    const ctx = requireCompanyScope(request);
    const { id } = request.params;
    await assertItemRateWriteAllowed(request, request.body);
    const row = await inventoryItems.updateStockItem(ctx.pg, ctx.companyId, id, request.body, actorFrom(request));
    return reply.status(HTTP_STATUS.OK).send(await presentItemForRequest(request, row));
}
//# sourceMappingURL=inventory.items.controller.js.map