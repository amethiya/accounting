import { GST_READINESS_ERRORS_HEADER, type Gstr1ExportQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './gst.gstr1.export.service.js';
import { gstCtx } from './gst.settings.controller.js';
import { HTTP_STATUS } from '../../common/http.js';

/** HTTP translation only (T-1903): the company comes from the session, never the client. */
export async function exportGstr1(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const file = await service.exportGstr1(gstCtx(request), request.query as Gstr1ExportQuery);
  await reply
    .status(HTTP_STATUS.OK)
    .header('Content-Type', file.contentType)
    .header('Content-Disposition', `attachment; filename="${file.filename}"`)
    .header('Cache-Control', 'no-store')
    .header(GST_READINESS_ERRORS_HEADER, String(file.readinessErrors))
    .header('Access-Control-Expose-Headers', `${GST_READINESS_ERRORS_HEADER}, Content-Disposition`)
    .send(file.body);
}
