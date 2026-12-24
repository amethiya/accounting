import {
  createDebitNoteBody,
  createDebitNoteResponse,
  debitNoteListQuery,
  purchaseDebitNoteListResponse,
  purchaseDocumentDetail,
  purchaseExpectedVersionBody,
  purchaseIdParams,
  purchasePostBody,
  purchaseVoidBody,
  purchaseWriteResponse,
  updateDebitNoteBody,
} from '@books/shared';
import { z } from 'zod';

import * as controller from './purchase.debit-notes.controller.js';
import { DEBIT_NOTE_SPEC } from './purchase.debit-notes.service.js';
import { companyGuard, makePurchaseDocumentController } from './purchase.documents.controller.js';
import './purchase.guards.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Debit notes, `/api/v1/purchase/debit-notes` and `POST /purchase/bills/:id/debit-note` (T-1405). Every
 * `requiredPermission` is written out literally at the call site so the `onRoute` enumeration sees a
 * real declaration per route (a route without one denies). The post route also needs the direct-post
 * gate in the controller. No route takes a company id from the client: the company comes from the
 * caller's session (`X-Company-Id`, verified by the tenancy plugin). There is no free-standing create:
 * every debit note starts from a bill.
 */
export const purchaseDebitNotesRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['purchase'];
  const preValidation = companyGuard;
  const shared = makePurchaseDocumentController(DEBIT_NOTE_SPEC);
  const discardResult = z.object({ document: purchaseDocumentDetail });

  app.get(
    '/purchase/debit-notes',
    { config: { requiredPermission: 'purchase.view' }, preValidation, schema: { tags, querystring: debitNoteListQuery, response: { 200: purchaseDebitNoteListResponse } } },
    shared.list,
  );
  app.get(
    '/purchase/debit-notes/:id',
    { config: { requiredPermission: 'purchase.view' }, preValidation, schema: { tags, params: purchaseIdParams, response: { 200: purchaseDocumentDetail } } },
    shared.get,
  );
  app.post(
    '/purchase/bills/:id/debit-note',
    { config: { requiredPermission: 'purchase.create' }, preValidation, schema: { tags, params: purchaseIdParams, body: createDebitNoteBody, response: { 201: createDebitNoteResponse } } },
    controller.createFromBill,
  );
  app.put(
    '/purchase/debit-notes/:id',
    { config: { requiredPermission: 'purchase.edit' }, preValidation, schema: { tags, params: purchaseIdParams, body: updateDebitNoteBody, response: { 200: purchaseWriteResponse } } },
    controller.update,
  );
  app.post(
    '/purchase/debit-notes/:id/post',
    { config: { requiredPermission: 'purchase.approve' }, preValidation, schema: { tags, params: purchaseIdParams, body: purchasePostBody, response: { 200: purchaseWriteResponse } } },
    controller.post,
  );
  app.post(
    '/purchase/debit-notes/:id/discard',
    { config: { requiredPermission: 'purchase.edit' }, preValidation, schema: { tags, params: purchaseIdParams, body: purchaseExpectedVersionBody, response: { 200: discardResult } } },
    shared.discard,
  );
  app.post(
    '/purchase/debit-notes/:id/void',
    { config: { requiredPermission: 'purchase.delete' }, preValidation, schema: { tags, params: purchaseIdParams, body: purchaseVoidBody, response: { 200: purchaseWriteResponse } } },
    controller.voidDebitNote,
  );
};
