import { createGstVoucherBody, gstVoucherDraftResponse, gstVoucherParams } from '@books/shared';

import * as controller from './gst.setoff.controller.js';
import { companyGuard } from './gst.settings.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** T-1909: draft set-off journal and tax payment voucher from the GSTR-3B working. `requiredPermission` is literal; the service also checks `accounting.create`. */
export const gstSetoffRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/gst/gstr3b/:period/vouchers',
    {
      config: { requiredPermission: 'gst.create' },
      preValidation: companyGuard,
      schema: { tags: ['gst'], params: gstVoucherParams, body: createGstVoucherBody, response: { 201: gstVoucherDraftResponse } },
    },
    controller.createVoucher,
  );
};
