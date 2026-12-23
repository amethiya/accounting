import {
  gstRateClassificationsResponse,
  gstRulesAsOfQuery,
  gstRulesAsOfResponse,
  gstSettingsView,
  gstUnitMappingsResponse,
  gstUqcCodesResponse,
  setRateClassificationsBody,
  setUnitMappingsBody,
  updateGstSettingsBody,
} from '@books/shared';

import { gstGstr1ExportRoutes } from './gst.gstr1.export.routes.js';
import { gstGstr1Routes } from './gst.gstr1.routes.js';
import { gstGstr2bUploadsRoutes } from './gst.gstr2b.uploads.routes.js';
import { gstGstr3bRoutes } from './gst.gstr3b.routes.js';
import { gstItcMatchRoutes } from './gst.itc-match.routes.js';
import { gstPeriodsRoutes } from './gst.periods.routes.js';
import { gstPracticeRoutes } from './gst.practice.routes.js';
import { gstSetoffRoutes } from './gst.setoff.routes.js';
import * as controller from './gst.settings.controller.js';
import './gst.year-end-check.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * The company GST API (T-1901), all under `/api/v1/gst`. Every `requiredPermission` is written out literally at the
 * call site. The company guard is a `preValidation` hook so a company-less caller gets 403 before any body is parsed.
 */
export const gstRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['gst'];
  const preValidation = controller.companyGuard;

  app.get(
    '/gst/settings',
    { config: { requiredPermission: 'gst.view', requiredFeature: null }, preValidation, schema: { tags, response: { 200: gstSettingsView } } },
    controller.getSettings,
  );
  app.put(
    '/gst/settings',
    { config: { requiredPermission: 'gst.edit', requiredFeature: null }, preValidation, schema: { tags, body: updateGstSettingsBody, response: { 200: gstSettingsView } } },
    controller.putSettings,
  );
  app.get(
    '/gst/rate-classifications',
    { config: { requiredPermission: 'gst.view', requiredFeature: null }, preValidation, schema: { tags, response: { 200: gstRateClassificationsResponse } } },
    controller.getRateClassifications,
  );
  app.put(
    '/gst/rate-classifications',
    {
      config: { requiredPermission: 'gst.edit', requiredFeature: null },
      preValidation,
      schema: { tags, body: setRateClassificationsBody, response: { 200: gstRateClassificationsResponse } },
    },
    controller.putRateClassifications,
  );
  app.get(
    '/gst/unit-mappings',
    { config: { requiredPermission: 'gst.view', requiredFeature: null }, preValidation, schema: { tags, response: { 200: gstUnitMappingsResponse } } },
    controller.getUnitMappings,
  );
  app.put(
    '/gst/unit-mappings',
    { config: { requiredPermission: 'gst.edit', requiredFeature: null }, preValidation, schema: { tags, body: setUnitMappingsBody, response: { 200: gstUnitMappingsResponse } } },
    controller.putUnitMappings,
  );
  app.get(
    '/gst/uqc-codes',
    { config: { requiredPermission: 'gst.view', requiredFeature: null }, preValidation, schema: { tags, response: { 200: gstUqcCodesResponse } } },
    controller.getUqcCodes,
  );
  app.get(
    '/gst/rules',
    { config: { requiredPermission: 'gst.view', requiredFeature: null }, preValidation, schema: { tags, querystring: gstRulesAsOfQuery, response: { 200: gstRulesAsOfResponse } } },
    controller.getRules,
  );

  // T-1902: GSTR-1 working and readiness.
  await app.register(gstGstr1Routes);

  // T-1903: GSTR-1 file exports.
  await app.register(gstGstr1ExportRoutes);

  // T-1905: GSTR-2B uploads.
  await app.register(gstGstr2bUploadsRoutes);

  // T-1906: GSTR-2B to books ITC match.
  await app.register(gstItcMatchRoutes);

  // T-1907: GSTR-3B working, workbook and print.
  await app.register(gstGstr3bRoutes);

  // T-1908: return period status, snapshot and drift.
  await app.register(gstPeriodsRoutes);
  await app.register(gstPracticeRoutes);

  // T-1909: draft set-off journal and payment voucher.
  await app.register(gstSetoffRoutes);
};
