import {
  billFirmFeesBody,
  billFirmFeesResponse,
  firmFeeListQuery,
  firmFeeListResponse,
  firmFeeOptionsQuery,
  firmFeeOptionsResponse,
  firmFeeParams,
  removeFirmFeeQuery,
  saveFirmFeeSettingsBody,
  setFirmFeesBody,
} from '@books/shared';
import { z } from 'zod';

import * as c from './firm-fees.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * T-5802 - an accounting firm's fees. `/practice/fees` is the firm's own view (`X-Scope: ca_firm:<id>`); billing is sent as
 * the firm's own company (`X-Company-Id`), because that is whose books the invoices go into.
 */
export const firmFeesRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['practice'];
  const preValidation = c.firmGuard;
  const view = { requiredPermission: 'settings.view' as const };
  const edit = { requiredPermission: 'settings.edit' as const };
  const noContent = { 204: z.void() };

  app.get('/practice/fees', { config: view, preValidation, schema: { tags, summary: "Every client's fee and whether a month is billed", querystring: firmFeeListQuery, response: { 200: firmFeeListResponse } } }, c.list);
  app.put('/practice/fees', { config: edit, preValidation, schema: { tags, summary: 'Set the same fee for one or many clients', body: setFirmFeesBody, response: noContent } }, c.setFees);
  // Static segments before `:companyId`.
  app.get('/practice/fees/options', { config: edit, preValidation, schema: { tags, summary: "Companies and services to bill from", querystring: firmFeeOptionsQuery, response: { 200: firmFeeOptionsResponse } } }, c.options);
  app.put('/practice/fees/settings', { config: edit, preValidation, schema: { tags, summary: "The firm's own company and its service", body: saveFirmFeeSettingsBody, response: noContent } }, c.saveSettings);
  app.delete('/practice/fees/:companyId', { config: edit, preValidation, schema: { tags, params: firmFeeParams, querystring: removeFirmFeeQuery, response: noContent } }, c.removeFee);
  app.post('/firm-fees/invoices', { config: { requiredPermission: 'sales.create' }, schema: { tags, summary: "Bill a month's fees", body: billFirmFeesBody, response: { 201: billFirmFeesResponse } } }, c.bill);
};
