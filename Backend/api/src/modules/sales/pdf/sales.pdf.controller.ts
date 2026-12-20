import type { SalesDocType } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import type { CopyKind } from './sales.pdf.model.js';
import { renderSalesDocument } from './sales.pdf.service.js';
import { HTTP_STATUS } from '../../../common/http.js';
import { salesCtxOf } from '../sales.documents.controller.js';

/**
 * T-1307: HTTP translation for the sales PDFs. The document type comes from the route (the path), never the
 * client; the company comes from the session. Rules live in the service.
 */
interface PdfQuery {
  copy?: CopyKind;
  download?: '0' | '1';
}

export function makePdfHandler(docType: SalesDocType) {
  return async function handler(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const ctx = await salesCtxOf(request);
    const { id } = request.params as { id: string };
    const query = request.query as PdfQuery;
    const { pdf, filename } = await renderSalesDocument(
      ctx,
      request.tenancy!,
      docType,
      id,
      { copy: query.copy ?? 'original' },
      { debug: (obj, msg) => request.log.debug(obj, msg) },
    );
    await reply
      .status(HTTP_STATUS.OK)
      .header('Content-Type', 'application/pdf')
      .header('Content-Disposition', `${query.download === '1' ? 'attachment' : 'inline'}; filename="${filename}"`)
      .header('Cache-Control', 'no-store')
      .send(pdf);
  };
}
