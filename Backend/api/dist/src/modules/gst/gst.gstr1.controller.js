import * as service from './gst.gstr1.service.js';
import { gstCtx } from './gst.settings.controller.js';
import { HTTP_STATUS } from '../../common/http.js';
export async function getSummary(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.getSummary(gstCtx(request), request.query.period));
}
export async function getSection(request, reply) {
    const { section } = request.params;
    await reply.status(HTTP_STATUS.OK).send(await service.getSection(gstCtx(request), section, request.query));
}
//# sourceMappingURL=gst.gstr1.controller.js.map