import {
  itcCandidateQuery,
  itcCandidatesResponse,
  itcMatchListResponse,
  itcMatchQuery,
  itcMatchRow,
  itcMatchSummaryQuery,
  itcMatchSummaryView,
  itcRowKeyParams,
  makeDraftBillsBody,
  makeDraftBillsResponse,
  setItcDecisionBody,
} from '@books/shared';

import * as controller from './gst.itc-match.controller.js';
import { companyGuard } from './gst.settings.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * GSTR-2B to books ITC match (T-1906), under `/api/v1/gst/itc-match`. Every `requiredPermission` is written literally
 * at the call site. The company comes from the session, never the client. `rowKey` is URL-encoded (it contains `|`).
 */
export const gstItcMatchRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['gst'];
  const preValidation = companyGuard;

  app.get(
    '/gst/itc-match/summary',
    { config: { requiredPermission: 'gst.view' }, preValidation, schema: { tags, querystring: itcMatchSummaryQuery, response: { 200: itcMatchSummaryView } } },
    controller.getSummary,
  );
  app.get(
    '/gst/itc-match',
    { config: { requiredPermission: 'gst.view' }, preValidation, schema: { tags, querystring: itcMatchQuery, response: { 200: itcMatchListResponse } } },
    controller.list,
  );
  app.get(
    '/gst/itc-match/candidates',
    { config: { requiredPermission: 'gst.view' }, preValidation, schema: { tags, querystring: itcCandidateQuery, response: { 200: itcCandidatesResponse } } },
    controller.listCandidates,
  );
  // The service also asks for `purchase.create`: it makes bills.
  app.post(
    '/gst/itc-match/draft-bills',
    { config: { requiredPermission: 'gst.edit' }, preValidation, schema: { tags, body: makeDraftBillsBody, response: { 200: makeDraftBillsResponse } } },
    controller.makeDraftBills,
  );
  app.put(
    '/gst/itc-match/decisions/:rowKey',
    {
      config: { requiredPermission: 'gst.edit' },
      preValidation,
      schema: { tags, params: itcRowKeyParams, body: setItcDecisionBody, response: { 200: itcMatchRow } },
    },
    controller.setDecision,
  );
  app.delete(
    '/gst/itc-match/decisions/:rowKey',
    { config: { requiredPermission: 'gst.edit' }, preValidation, schema: { tags, params: itcRowKeyParams, response: { 200: itcMatchRow } } },
    controller.clearDecision,
  );
};
