import { chequeLayoutBody, chequeLayoutParams, chequeLayoutView, chequePrintBody, chequePrintView, type ChequeLayoutBody, type ChequePrintBody } from '@books/shared';
import { z } from 'zod';

import * as cheques from './banking.cheque-print.service.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { action, companyGuard as preValidation, moduleCtx } from '../../common/module-kit.js';
import { todayIst } from '../notifications/notifications.dates.js';
import { sendPdf } from '../printing/printing.send.js';

/** T-6509: cheque printing. Laying a cheque out is `banking.edit`; printing one is `banking.print`. */
export const bankingChequePrintRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['banking'];
  const layout = { params: chequeLayoutParams, response: { 200: chequeLayoutView } };
  const params = z.object({ documentId: z.string().uuid() });

  app.get(
    '/banking/cheque-layouts/:bankAccountId',
    { config: { requiredPermission: 'banking.view' }, preValidation, schema: { tags, ...layout } },
    action<{ bankAccountId: string }>((ctx, { params: p }) => cheques.getLayout(ctx, p.bankAccountId)),
  );
  app.put(
    '/banking/cheque-layouts/:bankAccountId',
    { config: { requiredPermission: 'banking.edit' }, preValidation, schema: { tags, ...layout, body: chequeLayoutBody } },
    action<{ bankAccountId: string }, unknown, ChequeLayoutBody>((ctx, { params: p, body }) => cheques.putLayout(ctx, p.bankAccountId, body.layout)),
  );
  app.post('/banking/cheque-layouts/sample', { config: { requiredPermission: 'banking.print' }, preValidation, schema: { tags, body: chequeLayoutBody } }, async (request, reply) => {
    await sendPdf(reply, await cheques.sample((request.body as ChequeLayoutBody).layout, todayIst()), 'cheque-sample.pdf');
  });
  app.get(
    '/banking/cheques/:documentId/print',
    { config: { requiredPermission: 'banking.print' }, preValidation, schema: { tags, params, response: { 200: chequePrintView } } },
    action<{ documentId: string }>((ctx, { params: p }) => cheques.getPrint(ctx, p.documentId)),
  );
  app.post('/banking/cheques/:documentId/print', { config: { requiredPermission: 'banking.print' }, preValidation, schema: { tags, params, body: chequePrintBody } }, async (request, reply) => {
    const ctx = await moduleCtx(request);
    await sendPdf(reply, await cheques.print(ctx, (request.params as { documentId: string }).documentId, request.body as ChequePrintBody), 'cheque.pdf');
  });
};
