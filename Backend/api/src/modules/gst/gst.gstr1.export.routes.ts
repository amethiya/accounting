import { gstr1ExportQuery } from '@books/shared';

import * as exporter from './gst.gstr1.export.controller.js';
import { companyGuard } from './gst.settings.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** T-1903: the GSTR-1 file export, under `/api/v1/gst`. No response schema: the body is a file. */
export const gstGstr1ExportRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/gst/gstr1/export',
    { config: { requiredPermission: 'gst.export' }, preValidation: companyGuard, schema: { tags: ['gst'], querystring: gstr1ExportQuery } },
    exporter.exportGstr1,
  );
};
