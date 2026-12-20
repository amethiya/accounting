import { renderSalesDocument } from './sales.pdf.service.js';
import { HTTP_STATUS } from '../../../common/http.js';
import { salesCtxOf } from '../sales.documents.controller.js';
export function makePdfHandler(docType) {
    return async function handler(request, reply) {
        const ctx = await salesCtxOf(request);
        const { id } = request.params;
        const query = request.query;
        const { pdf, filename } = await renderSalesDocument(ctx, request.tenancy, docType, id, { copy: query.copy ?? 'original' }, { debug: (obj, msg) => request.log.debug(obj, msg) });
        await reply
            .status(HTTP_STATUS.OK)
            .header('Content-Type', 'application/pdf')
            .header('Content-Disposition', `${query.download === '1' ? 'attachment' : 'inline'}; filename="${filename}"`)
            .header('Cache-Control', 'no-store')
            .send(pdf);
    };
}
//# sourceMappingURL=sales.pdf.controller.js.map