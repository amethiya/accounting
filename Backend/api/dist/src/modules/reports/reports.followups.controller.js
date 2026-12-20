import { callerOf, scoped } from './reports.controller.js';
import * as service from './reports.followups.service.js';
import { HTTP_STATUS } from '../../common/http.js';
/** HTTP translation only (T-1712). The side comes from the route (which declares the side's key), never the client. */
export async function list(request, reply) {
    const { auth, tenancy, ctx } = scoped(request);
    await reply.status(HTTP_STATUS.OK).send(await service.list(ctx, await callerOf(auth, tenancy), request.query));
}
export async function summary(request, reply) {
    const { auth, tenancy, ctx } = scoped(request);
    await reply.status(HTTP_STATUS.OK).send(await service.summary(ctx, await callerOf(auth, tenancy)));
}
export function makeCreate(side) {
    return async function create(request, reply) {
        const { auth, tenancy, ctx } = scoped(request);
        await reply.status(HTTP_STATUS.CREATED).send(await service.create(ctx, await callerOf(auth, tenancy), tenancy, side, request.body));
    };
}
export function makeUpdate(side) {
    return async function update(request, reply) {
        const { auth, tenancy, ctx } = scoped(request);
        await reply
            .status(HTTP_STATUS.OK)
            .send(await service.update(ctx, await callerOf(auth, tenancy), tenancy, side, request.params.id, request.body));
    };
}
export function makeClose(side) {
    return async function close(request, reply) {
        const { auth, tenancy, ctx } = scoped(request);
        await reply
            .status(HTTP_STATUS.OK)
            .send(await service.close(ctx, await callerOf(auth, tenancy), side, request.params.id, request.body));
    };
}
//# sourceMappingURL=reports.followups.controller.js.map