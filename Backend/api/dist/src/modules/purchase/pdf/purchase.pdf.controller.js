import { renderPurchaseDocument } from './purchase.pdf.service.js';
import { HTTP_STATUS } from '../../../common/http.js';
import { purchaseCtxOf } from '../purchase.documents.controller.js';
/** T-1407: HTTP translation. The document type comes from the route, never the client; the company from the session. */
export function makePurchasePdfHandler(docType) {
    return async function handler(request, reply) {
        const ctx = await purchaseCtxOf(request);
        const { id } = request.params;
        const { download } = request.query;
        const { pdf, filename } = await renderPurchaseDocument(ctx, request.tenancy, docType, id, { debug: (obj, msg) => request.log.debug(obj, msg) });
        await reply
            .status(HTTP_STATUS.OK)
            .header('Content-Type', 'application/pdf')
            .header('Content-Disposition', `${download === '1' ? 'attachment' : 'inline'}; filename="${filename}"`)
            .header('Cache-Control', 'no-store')
            .send(pdf);
    };
}
//# sourceMappingURL=purchase.pdf.controller.js.map