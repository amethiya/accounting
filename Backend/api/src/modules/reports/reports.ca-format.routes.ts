import { caBalanceSheetQuery, caBalanceSheetResponse, caFormatHeadBody, caFormatNoteBody, type CaFormatHeadBody, type CaFormatNoteBody } from '@books/shared';

import * as service from './reports.ca-format.service.js';
import * as controller from './reports.controller.js';
import { HTTP_STATUS, type FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * T-5801: the balance sheet in the CA format. Reading follows the other financial statements; the two choices behind it
 * (which line a ledger sits on, the written notes) need `accounting.edit`. No route takes a company id from the client.
 */
export const reportsCaFormatRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['reports'];
  const preValidation = controller.companyGuard;

  app.get(
    '/reports/balance-sheet-ca',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: caBalanceSheetQuery, response: { 200: caBalanceSheetResponse } } },
    controller.makeRunHandler('balance_sheet_ca'),
  );
  app.put(
    '/reports/balance-sheet-ca/heads',
    { config: { requiredPermission: 'accounting.edit' }, preValidation, schema: { tags, body: caFormatHeadBody } },
    async (request, reply) => {
      const { auth, tenancy, ctx } = controller.scoped(request);
      await service.moveLedger(ctx, await controller.callerOf(auth, tenancy), request.body as CaFormatHeadBody);
      await reply.status(HTTP_STATUS.NO_CONTENT).send();
    },
  );
  app.put(
    '/reports/balance-sheet-ca/notes',
    { config: { requiredPermission: 'accounting.edit' }, preValidation, schema: { tags, body: caFormatNoteBody } },
    async (request, reply) => {
      const { auth, tenancy, ctx } = controller.scoped(request);
      await service.saveNote(ctx, await controller.callerOf(auth, tenancy), request.body as CaFormatNoteBody);
      await reply.status(HTTP_STATUS.NO_CONTENT).send();
    },
  );
};
