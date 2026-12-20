import { expensesCtxOf } from './expenses.documents.controller.js';
import * as service from './expenses.recurring.service.js';
import { HTTP_STATUS } from '../../common/http.js';
import { envelopeFor } from '../../plugins/error-handler.plugin.js';
export async function list(request, reply) {
    const ctx = await expensesCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await service.list(ctx, request.query));
}
export async function get(request, reply) {
    const ctx = await expensesCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await service.get(ctx, request.params.id));
}
export async function create(request, reply) {
    const ctx = await expensesCtxOf(request);
    await reply.status(HTTP_STATUS.CREATED).send({ profile: await service.create(ctx, request.body) });
}
export async function update(request, reply) {
    const ctx = await expensesCtxOf(request);
    const { expectedVersion, ...body } = request.body;
    await reply.status(HTTP_STATUS.OK).send({ profile: await service.update(ctx, request.params.id, body, expectedVersion) });
}
export async function pause(request, reply) {
    const ctx = await expensesCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send({ profile: await service.pause(ctx, request.params.id, request.body.expectedVersion) });
}
export async function resume(request, reply) {
    const ctx = await expensesCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send({ profile: await service.resume(ctx, request.params.id, request.body) });
}
export async function end(request, reply) {
    const ctx = await expensesCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send({ profile: await service.end(ctx, request.params.id, request.body.expectedVersion) });
}
/**
 * `expenses.create`. A save failure pauses the profile (T-1506 D6) and answers with that save's own error.
 * The error is sent as a reply rather than thrown, because a thrown error rolls the request transaction
 * back and the pause with it; the envelope is the error handler's own.
 */
export async function runNow(request, reply) {
    const ctx = await expensesCtxOf(request);
    const result = await service.runNow(ctx, request.params.id);
    if (!result.ok) {
        request.log.warn({ reason: result.error.reason }, 'Recurring run-now failed; the profile was paused');
        await reply.status(result.error.statusCode).send(envelopeFor(result.error));
        return;
    }
    await reply.status(HTTP_STATUS.OK).send({ profile: result.profile, generated: result.generated });
}
//# sourceMappingURL=expenses.recurring.controller.js.map