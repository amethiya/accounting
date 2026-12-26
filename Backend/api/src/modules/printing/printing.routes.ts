import { recordIdParams as params } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';

import { pageOptions } from './printing.layout.js';
import { sendPdf } from './printing.send.js';
import { letterhead, pdfFilename, type Letterhead } from './printing.service.js';
import { bankingSlip, slipHtml, voucherSlip, type Slip } from './printing.slip.js';
import { AppError } from '../../common/errors.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { companyGuard as preValidation, moduleCtx, type ModuleCtx } from '../../common/module-kit.js';
import { renderPdf } from '../../lib/pdf.js';
import * as accountingReports from '../accounting/accounting.reports.service.js';
import * as banking from '../banking/banking.documents.service.js';

const query = z.object({ download: z.enum(['0', '1']).default('0') });

/** T-6508: receipts, payments, contras and vouchers on paper. Read-only; the owning module decides who may see the record. */
export const printingRoutes: FastifyPluginAsyncZod = async (app) => {
  const schema = { params, querystring: query };

  const slip = (build: (ctx: ModuleCtx, id: string, head: Letterhead) => Promise<Slip>) => async (request: FastifyRequest, reply: FastifyReply) => {
    const ctx = await moduleCtx(request);
    const { id } = request.params as { id: string };
    const head = await letterhead(ctx, request.tenancy!);
    const page = await build(ctx, id, head);
    const { pdf } = await renderPdf(slipHtml(page), { ...pageOptions(page), unavailableReason: 'PRINTING_PDF_UNAVAILABLE' });
    await sendPdf(reply, page.issued && head.signing.sign ? await head.signing.sign(pdf) : pdf, pdfFilename(page.number, id), (request.query as { download: string }).download === '1');
  };

  app.get(
    '/accounting/vouchers/:id/pdf',
    { config: { requiredPermission: 'accounting.print' }, preValidation, schema: { tags: ['accounting'], ...schema } },
    slip(async (ctx, id, head) => {
      const voucher = await accountingReports.getVoucherView(ctx, id);
      if (voucher.status === 'discarded') throw new AppError('ACCOUNTING_VOUCHER_STATE_INVALID', { status: voucher.status, action: 'printed' });
      return voucherSlip(head, voucher);
    }),
  );
  app.get(
    '/banking/documents/:id/pdf',
    { config: { requiredPermission: 'banking.print' }, preValidation, schema: { tags: ['banking'], ...schema } },
    slip(async (ctx, id, head) => {
      const doc = await banking.getDetail(ctx, id);
      if (doc.status === 'discarded') throw new AppError('BANKING_STATE_INVALID', { status: doc.status, action: 'printed' });
      return bankingSlip(head, doc);
    }),
  );
};
