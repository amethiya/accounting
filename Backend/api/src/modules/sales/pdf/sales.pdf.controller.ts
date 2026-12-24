import type { PrintPreviewBody, SalesDocType } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import type { CopyKind } from './sales.pdf.model.js';
import { previewPrint, renderPackingList, renderSalesDocument, type SalesPdfResult } from './sales.pdf.service.js';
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
    await send(reply, { pdf, filename }, query.download === '1');
  };
}

async function send(reply: FastifyReply, { pdf, filename }: SalesPdfResult, download: boolean): Promise<void> {
  await reply
    .status(HTTP_STATUS.OK)
    .header('Content-Type', 'application/pdf')
    .header('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${filename}"`)
    .header('Cache-Control', 'no-store')
    .send(pdf);
}

export async function packingListPdf(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await salesCtxOf(request);
  const { id } = request.params as { id: string };
  const result = await renderPackingList(ctx, request.tenancy!, id, { debug: (obj, msg) => request.log.debug(obj, msg) });
  await send(reply, result, (request.query as PdfQuery).download === '1');
}

/** Draws nothing to paper: the page's HTML, for the designer to show beside its choices. */
export async function printPreview(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await salesCtxOf(request);
  await reply.status(HTTP_STATUS.OK).header('Cache-Control', 'no-store').send(await previewPrint(ctx, request.tenancy!, request.body as PrintPreviewBody));
}
