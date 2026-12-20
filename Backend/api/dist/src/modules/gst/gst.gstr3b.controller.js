import * as exporter from './gst.gstr3b.export.js';
import * as service from './gst.gstr3b.service.js';
import { gstCtx } from './gst.settings.controller.js';
import { HTTP_STATUS } from '../../common/http.js';
/** HTTP translation only (T-1907): the company comes from the session, never the client. */
export async function getGstr3b(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.buildGstr3bWorking(gstCtx(request), request.query.period));
}
async function sendFile(reply, file) {
    await reply
        .status(HTTP_STATUS.OK)
        .header('Content-Type', file.contentType)
        .header('Content-Disposition', `${file.disposition}; filename="${file.filename}"`)
        .header('Cache-Control', 'no-store')
        .header('Access-Control-Expose-Headers', 'Content-Disposition')
        .send(file.body);
}
export async function exportGstr3b(request, reply) {
    await sendFile(reply, await exporter.exportGstr3b(gstCtx(request), request.query));
}
export async function printGstr3b(request, reply) {
    await sendFile(reply, await exporter.printGstr3b(gstCtx(request), request.query.period));
}
//# sourceMappingURL=gst.gstr3b.controller.js.map