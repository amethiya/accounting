import * as service from './gst.setoff.service.js';
import { gstCtx } from './gst.settings.controller.js';
import { callerPermissions } from '../../common/caller-permissions.js';
import { HTTP_STATUS } from '../../common/http.js';
/** HTTP translation only (T-1909): the company comes from the session, the permission set from the caller. */
export async function createVoucher(request, reply) {
    const ctx = gstCtx(request);
    const permissions = await callerPermissions(request);
    const result = await service.createGstVoucherDraft(ctx, permissions, request.params.period, request.body);
    await reply.status(HTTP_STATUS.CREATED).send(result);
}
//# sourceMappingURL=gst.setoff.controller.js.map