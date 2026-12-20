import { gstr3bExportQuery, gstr3bQuery, gstr3bView } from '@books/shared';

import * as controller from './gst.gstr3b.controller.js';
import { companyGuard } from './gst.settings.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** T-1907: the GSTR-3B working, workbook and print, under `/api/v1/gst`. `requiredPermission` is literal at each call site. */
export const gstGstr3bRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['gst'];
  const preValidation = companyGuard;

  app.get(
    '/gst/gstr3b',
    { config: { requiredPermission: 'gst.view' }, preValidation, schema: { tags, querystring: gstr3bQuery, response: { 200: gstr3bView } } },
    controller.getGstr3b,
  );
  // The export and the print return files, so there is no response schema.
  app.get('/gst/gstr3b/export', { config: { requiredPermission: 'gst.export' }, preValidation, schema: { tags, querystring: gstr3bExportQuery } }, controller.exportGstr3b);
  app.get('/gst/gstr3b/print', { config: { requiredPermission: 'gst.print' }, preValidation, schema: { tags, querystring: gstr3bQuery } }, controller.printGstr3b);
};
