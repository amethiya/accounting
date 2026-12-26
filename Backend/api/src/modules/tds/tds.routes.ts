import {
  cancelTdsBody,
  createTdsDepositBody,
  createTdsEntryBody,
  createTdsHeldBody,
  setTdsChallanBody,
  setTdsHeldProofBody,
  setTdsPartySectionBody,
  tdsDepositsResponse,
  tdsDepositView,
  tdsEntriesResponse,
  tdsEntryResult,
  tdsExclusionBody,
  tdsExclusionParams,
  tdsExportQuery,
  tdsHeldExportQuery,
  tdsHeldInvoicesQuery,
  tdsHeldInvoicesResponse,
  tdsHeldResponse,
  tdsHeldResult,
  tdsHeldYearQuery,
  tdsIdParams,
  tdsPartiesResponse,
  tdsPartyParams,
  tdsPendingResponse,
  tdsDueView,
  tdsPeriodQuery,
  tdsSectionsResponse,
  tdsSettingsView,
  tdsSummaryView,
  tdsYearQuery,
  updateTdsSettingsBody,
} from '@books/shared';
import { z } from 'zod';

import * as controller from './tds.controller.js';
import * as held from './tds.held.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import './tds.guards.js';

/**
 * T-4901 (M13) - tax deducted (TDS) and collected (TCS), under `/api/v1/tds`. Recording and paying tax also needs the
 * accounting keys a voucher needs; the service checks those. No route here talks to a government system.
 */
export const tdsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['tds'];
  const preValidation = controller.companyGuard;
  const none = { 204: z.null() };

  app.get('/tds/sections', { config: { requiredPermission: 'tds.view' }, preValidation, schema: { tags, response: { 200: tdsSectionsResponse } } }, controller.getSections);
  app.get('/tds/settings', { config: { requiredPermission: 'tds.view' }, preValidation, schema: { tags, response: { 200: tdsSettingsView } } }, controller.getSettings);
  app.put(
    '/tds/settings',
    { config: { requiredPermission: 'tds.edit' }, preValidation, schema: { tags, body: updateTdsSettingsBody, response: { 200: tdsSettingsView } } },
    controller.putSettings,
  );
  app.get(
    '/tds/summary',
    { config: { requiredPermission: 'tds.view' }, preValidation, schema: { tags, querystring: tdsPeriodQuery, response: { 200: tdsSummaryView } } },
    controller.getSummary,
  );
  app.get('/tds/due', { config: { requiredPermission: 'tds.view' }, preValidation, schema: { tags, response: { 200: tdsDueView } } }, controller.getDue);
  app.get(
    '/tds/pending',
    { config: { requiredPermission: 'tds.view' }, preValidation, schema: { tags, querystring: tdsPeriodQuery, response: { 200: tdsPendingResponse } } },
    controller.getPending,
  );
  app.get(
    '/tds/parties',
    { config: { requiredPermission: 'tds.view' }, preValidation, schema: { tags, querystring: tdsYearQuery, response: { 200: tdsPartiesResponse } } },
    controller.getParties,
  );
  app.put(
    '/tds/parties/:partyId',
    { config: { requiredPermission: 'tds.edit' }, preValidation, schema: { tags, params: tdsPartyParams, body: setTdsPartySectionBody, response: none } },
    controller.putPartySection,
  );
  app.post(
    '/tds/exclusions',
    { config: { requiredPermission: 'tds.edit' }, preValidation, schema: { tags, body: tdsExclusionBody, response: none } },
    controller.postExclusion,
  );
  app.delete(
    '/tds/exclusions/:kind/:sourceType/:sourceId',
    { config: { requiredPermission: 'tds.edit' }, preValidation, schema: { tags, params: tdsExclusionParams, response: none } },
    controller.deleteExclusion,
  );
  app.get(
    '/tds/entries',
    { config: { requiredPermission: 'tds.view' }, preValidation, schema: { tags, querystring: tdsPeriodQuery, response: { 200: tdsEntriesResponse } } },
    controller.getEntries,
  );
  app.post(
    '/tds/entries',
    { config: { requiredPermission: 'tds.create' }, preValidation, schema: { tags, body: createTdsEntryBody, response: { 201: tdsEntryResult } } },
    controller.postEntry,
  );
  app.post(
    '/tds/entries/:id/match',
    { config: { requiredPermission: 'tds.edit' }, preValidation, schema: { tags, params: tdsIdParams, response: { 200: tdsEntryResult } } },
    controller.matchEntry,
  );
  app.post(
    '/tds/entries/:id/cancel',
    { config: { requiredPermission: 'tds.edit' }, preValidation, schema: { tags, params: tdsIdParams, body: cancelTdsBody, response: { 200: tdsEntryResult } } },
    controller.cancelEntry,
  );
  app.get(
    '/tds/deposits',
    { config: { requiredPermission: 'tds.view' }, preValidation, schema: { tags, querystring: tdsPeriodQuery, response: { 200: tdsDepositsResponse } } },
    controller.getDeposits,
  );
  app.post(
    '/tds/deposits',
    { config: { requiredPermission: 'tds.create' }, preValidation, schema: { tags, body: createTdsDepositBody, response: { 201: tdsDepositView } } },
    controller.postDeposit,
  );
  app.put(
    '/tds/deposits/:id/challan',
    { config: { requiredPermission: 'tds.edit' }, preValidation, schema: { tags, params: tdsIdParams, body: setTdsChallanBody, response: { 200: tdsDepositView } } },
    controller.putChallan,
  );
  app.post(
    '/tds/deposits/:id/cancel',
    { config: { requiredPermission: 'tds.edit' }, preValidation, schema: { tags, params: tdsIdParams, body: cancelTdsBody, response: { 200: tdsDepositView } } },
    controller.cancelDeposit,
  );
  app.get('/tds/export', { config: { requiredPermission: 'tds.export' }, preValidation, schema: { tags, querystring: tdsExportQuery } }, controller.exportQuarter);

  // T-5502: tax customers held back before paying us.
  app.get(
    '/tds/held-back',
    { config: { requiredPermission: 'tds.view' }, preValidation, schema: { tags, querystring: tdsHeldYearQuery, response: { 200: tdsHeldResponse } } },
    held.list,
  );
  app.get(
    '/tds/held-back/invoices',
    { config: { requiredPermission: 'tds.view' }, preValidation, schema: { tags, querystring: tdsHeldInvoicesQuery, response: { 200: tdsHeldInvoicesResponse } } },
    held.invoices,
  );
  app.get('/tds/held-back/export', { config: { requiredPermission: 'tds.export' }, preValidation, schema: { tags, querystring: tdsHeldExportQuery } }, held.exportYear);
  app.post(
    '/tds/held-back',
    { config: { requiredPermission: 'tds.create' }, preValidation, schema: { tags, body: createTdsHeldBody, response: { 201: tdsHeldResult } } },
    held.create,
  );
  app.put(
    '/tds/held-back/:id/proof',
    { config: { requiredPermission: 'tds.edit' }, preValidation, schema: { tags, params: tdsIdParams, body: setTdsHeldProofBody, response: { 200: tdsHeldResult } } },
    held.proof,
  );
  app.post(
    '/tds/held-back/:id/match',
    { config: { requiredPermission: 'tds.edit' }, preValidation, schema: { tags, params: tdsIdParams, response: { 200: tdsHeldResult } } },
    held.match,
  );
  app.post(
    '/tds/held-back/:id/cancel',
    { config: { requiredPermission: 'tds.edit' }, preValidation, schema: { tags, params: tdsIdParams, body: cancelTdsBody, response: { 200: tdsHeldResult } } },
    held.cancel,
  );
};
