import * as service from './gst.periods.service.js';
import { gstCtx } from './gst.settings.controller.js';
import { HTTP_STATUS } from '../../common/http.js';
/** HTTP translation only (T-1908): the company comes from the session, never the client. */
export async function list(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.listForFy(gstCtx(request), request.query));
}
export async function get(request, reply) {
    const p = request.params;
    await reply.status(HTTP_STATUS.OK).send(await service.getPeriod(gstCtx(request), p.type, p.period));
}
export async function drift(request, reply) {
    const p = request.params;
    await reply.status(HTTP_STATUS.OK).send(await service.getDrift(gstCtx(request), p.type, p.period));
}
const act = (action) => async (request, reply) => {
    const p = request.params;
    await reply.status(HTTP_STATUS.OK).send(await service.transition(gstCtx(request), action, p.type, p.period, request.body));
};
export const prepare = act('prepare');
export const unprepare = act('unprepare');
export const file = act('file');
export const reopen = act('reopen');
//# sourceMappingURL=gst.periods.controller.js.map