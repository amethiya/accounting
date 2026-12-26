import {
  gstAdvance,
  gstAdvanceBody,
  gstAdvanceInvoiceList,
  gstAdvanceList,
  gstAdvanceQuery,
  gstAdvanceReceiptList,
  gstAdvanceUndoUseBody,
  gstAdvanceUseBody,
  reasonBody,
  recordIdParams as params,
  type GstAdvanceBody,
  type GstAdvanceQuery,
  type GstAdvanceUndoUseBody,
  type GstAdvanceUseBody,
  type ReasonBody,
} from '@books/shared';

import * as service from './gst-advances.service.js';
import { HTTP_STATUS, type FastifyPluginAsyncZod } from '../../common/http.js';
import { action, companyGuard as preValidation } from '../../common/module-kit.js';

/** T-6704: GST on money received before the invoice, under `/api/v1/gst/advances`. A write also needs the right to post entries. */
export const gstAdvancesRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['gst'];
  const view = { requiredPermission: 'gst.view' } as const;
  type P = { id: string };
  app.get('/gst/advances', { config: view, preValidation, schema: { tags, querystring: gstAdvanceQuery, response: { 200: gstAdvanceList } } }, action<unknown, GstAdvanceQuery>((ctx, { query }) => service.list(ctx, query)));
  app.get('/gst/advances/receipts', { config: view, preValidation, schema: { tags, response: { 200: gstAdvanceReceiptList } } }, action((ctx) => service.listReceipts(ctx)));
  app.get('/gst/advances/:id/invoices', { config: view, preValidation, schema: { tags, params, response: { 200: gstAdvanceInvoiceList } } }, action<P>((ctx, { params: p }) => service.listInvoices(ctx, p.id)));
  app.post(
    '/gst/advances',
    { config: { requiredPermission: 'gst.create' }, preValidation, schema: { tags, body: gstAdvanceBody, response: { 201: gstAdvance } } },
    action<unknown, unknown, GstAdvanceBody>((ctx, { body }) => service.record(ctx, body), HTTP_STATUS.CREATED),
  );
  app.post(
    '/gst/advances/:id/use',
    { config: { requiredPermission: 'gst.edit' }, preValidation, schema: { tags, params, body: gstAdvanceUseBody, response: { 200: gstAdvance } } },
    action<P, unknown, GstAdvanceUseBody>((ctx, { params: p, body }) => service.use(ctx, p.id, body)),
  );
  app.post(
    '/gst/advances/:id/undo-use',
    { config: { requiredPermission: 'gst.edit' }, preValidation, schema: { tags, params, body: gstAdvanceUndoUseBody, response: { 200: gstAdvance } } },
    action<P, unknown, GstAdvanceUndoUseBody>((ctx, { params: p, body }) => service.undoUse(ctx, p.id, body)),
  );
  app.post(
    '/gst/advances/:id/cancel',
    { config: { requiredPermission: 'gst.edit' }, preValidation, schema: { tags, params, body: reasonBody, response: { 200: gstAdvance } } },
    action<P, unknown, ReasonBody>((ctx, { params: p, body }) => service.cancel(ctx, p.id, body)),
  );
};
