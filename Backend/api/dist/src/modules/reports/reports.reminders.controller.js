import { callerOf, scoped } from './reports.controller.js';
import * as service from './reports.reminders.service.js';
import { HTTP_STATUS } from '../../common/http.js';
/** HTTP translation only (T-1712). The company comes from the verified tenancy context, never the client. */
export async function preview(request, reply) {
    const { auth, tenancy, ctx } = scoped(request);
    await reply.status(HTTP_STATUS.OK).send(await service.preview(ctx, await callerOf(auth, tenancy), tenancy, request.body.partyId));
}
export async function send(request, reply) {
    const { auth, tenancy, ctx } = scoped(request);
    await reply.status(HTTP_STATUS.ACCEPTED).send(await service.send(ctx, await callerOf(auth, tenancy), tenancy, request.body));
}
export async function list(request, reply) {
    const { auth, tenancy, ctx } = scoped(request);
    await reply.status(HTTP_STATUS.OK).send(await service.list(ctx, await callerOf(auth, tenancy), request.query));
}
export async function get(request, reply) {
    const { auth, tenancy, ctx } = scoped(request);
    await reply.status(HTTP_STATUS.OK).send(await service.get(ctx, await callerOf(auth, tenancy), request.params.id));
}
export async function getTemplate(request, reply) {
    const { auth, tenancy, ctx } = scoped(request);
    await reply.status(HTTP_STATUS.OK).send(await service.getTemplate(ctx, await callerOf(auth, tenancy), request.query));
}
export async function putTemplate(request, reply) {
    const { auth, tenancy, ctx } = scoped(request);
    await reply.status(HTTP_STATUS.OK).send(await service.putTemplate(ctx, await callerOf(auth, tenancy), request.body));
}
export async function resetTemplate(request, reply) {
    const { auth, tenancy, ctx } = scoped(request);
    await service.resetTemplate(ctx, await callerOf(auth, tenancy), request.query);
    await reply.status(HTTP_STATUS.NO_CONTENT).send();
}
//# sourceMappingURL=reports.reminders.controller.js.map