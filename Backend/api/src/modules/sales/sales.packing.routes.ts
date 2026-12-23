import { packingListView, putPackingListBody, salesIdParams } from '@books/shared';

import { companyGuard, salesCtxOf } from './sales.documents.controller.js';
import * as packing from './sales.packing.service.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** The packing list of a proforma, an invoice or a challan, `/api/v1/sales/documents/:id/packing-list`. Its PDF is with the others. */
export const salesPackingRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['sales'];
  const preValidation = companyGuard;
  const params = salesIdParams;

  app.get(
    '/sales/documents/:id/packing-list',
    { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, params, response: { 200: packingListView } } },
    async (request) => packing.get(await salesCtxOf(request), request.params.id),
  );
  app.put(
    '/sales/documents/:id/packing-list',
    { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params, body: putPackingListBody, response: { 200: packingListView } } },
    async (request) => packing.save(await salesCtxOf(request), request.params.id, request.body),
  );
};
