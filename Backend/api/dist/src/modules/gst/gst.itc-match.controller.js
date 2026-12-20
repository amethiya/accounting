import * as service from './gst.itc-match.service.js';
import { gstCtx } from './gst.settings.controller.js';
import { HTTP_STATUS } from '../../common/http.js';
export async function getSummary(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.getSummary(gstCtx(request), request.query.period));
}
export async function list(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.list(gstCtx(request), request.query));
}
export async function listCandidates(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.listCandidates(gstCtx(request), request.query));
}
export async function setDecision(request, reply) {
    await reply
        .status(HTTP_STATUS.OK)
        .send(await service.setDecision(gstCtx(request), request.params.rowKey, request.body));
}
export async function clearDecision(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.clearDecision(gstCtx(request), request.params.rowKey));
}
//# sourceMappingURL=gst.itc-match.controller.js.map