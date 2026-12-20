import * as service from './gst.readiness.service.js';
import { gstCtx } from './gst.settings.controller.js';
import { HTTP_STATUS } from '../../common/http.js';
export async function getReadiness(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.getReadiness(gstCtx(request), request.query.period));
}
//# sourceMappingURL=gst.readiness.controller.js.map