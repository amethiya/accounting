import {
  createCreditNoteBody,
  createCreditNoteResponse,
  creditNoteListQuery,
  salesDocumentDetail,
  salesCreditNoteListResponse,
  salesExpectedVersionBody,
  salesIdParams,
  salesPostBody,
  salesVoidBody,
  salesWriteResponse,
  updateCreditNoteBody,
} from '@books/shared';
import { z } from 'zod';

import * as controller from './sales.credit-notes.controller.js';
import { CREDIT_NOTE_SPEC } from './sales.credit-notes.service.js';
import { companyGuard, makeSalesDocumentController } from './sales.documents.controller.js';
import './sales.guards.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Credit notes, `/api/v1/sales/credit-notes` and `POST /sales/invoices/:id/credit-note` (T-1305).
 * Every `requiredPermission` is written out literally at the call site so the `onRoute`
 * enumeration sees a real declaration per route (a route without one denies). The post route
 * also needs the direct-post gate in the controller. No route takes a company id from the
 * client: the company comes from the caller's session (`X-Company-Id`, verified by the tenancy
 * plugin). There is no free-standing create: every credit note starts from an invoice.
 */
export const salesCreditNotesRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['sales'];
  const preValidation = companyGuard;
  const shared = makeSalesDocumentController(CREDIT_NOTE_SPEC);
  const discardResult = z.object({ document: salesDocumentDetail });

  app.get(
    '/sales/credit-notes',
    { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, querystring: creditNoteListQuery, response: { 200: salesCreditNoteListResponse } } },
    shared.list,
  );
  app.get(
    '/sales/credit-notes/:id',
    { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, params: salesIdParams, response: { 200: salesDocumentDetail } } },
    shared.get,
  );
  app.post(
    '/sales/invoices/:id/credit-note',
    { config: { requiredPermission: 'sales.create' }, preValidation, schema: { tags, params: salesIdParams, body: createCreditNoteBody, response: { 201: createCreditNoteResponse } } },
    controller.createFromInvoice,
  );
  app.put(
    '/sales/credit-notes/:id',
    { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: updateCreditNoteBody, response: { 200: salesWriteResponse } } },
    controller.update,
  );
  app.post(
    '/sales/credit-notes/:id/post',
    { config: { requiredPermission: 'sales.approve' }, preValidation, schema: { tags, params: salesIdParams, body: salesPostBody, response: { 200: salesWriteResponse } } },
    controller.post,
  );
  app.post(
    '/sales/credit-notes/:id/discard',
    { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: salesExpectedVersionBody, response: { 200: discardResult } } },
    shared.discard,
  );
  app.post(
    '/sales/credit-notes/:id/void',
    { config: { requiredPermission: 'sales.delete' }, preValidation, schema: { tags, params: salesIdParams, body: salesVoidBody, response: { 200: salesWriteResponse } } },
    controller.voidCreditNote,
  );
};
