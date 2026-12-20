import { createGstVoucherBody, gstVoucherDraftResponse, gstVoucherParams } from '@books/shared';
import * as controller from './gst.setoff.controller.js';
import { companyGuard } from './gst.settings.controller.js';
/** T-1909: draft set-off journal and tax payment voucher from the GSTR-3B working. `requiredPermission` is literal; the service also checks `accounting.create`. */
export const gstSetoffRoutes = async (app) => {
    app.post('/gst/gstr3b/:period/vouchers', {
        config: { requiredPermission: 'gst.create' },
        preValidation: companyGuard,
        schema: { tags: ['gst'], params: gstVoucherParams, body: createGstVoucherBody, response: { 201: gstVoucherDraftResponse } },
    }, controller.createVoucher);
};
//# sourceMappingURL=gst.setoff.routes.js.map