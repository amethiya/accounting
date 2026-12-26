import {
  gstPaymentRegisterQuery,
  gstPaymentRegisterResponse,
  itcRegisterQuery,
  itcRegisterResponse,
  rcmRegisterQuery,
  rcmRegisterResponse,
  interestChargesSummaryQuery,
  interestChargesSummaryResponse,
  statementCategorySummaryQuery,
  statementCategorySummaryResponse,
} from '@books/shared';

import * as controller from './reports.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** T-2004: the tax-filing support reports. Declared key is the first view key; `reports.access.ts` adds the rest. */
export const reportsTaxFilingRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['reports'];
  const preValidation = controller.companyGuard;

  app.get(
    '/reports/statement-category-summary',
    {
      config: { requiredPermission: 'reports.view' },
      preValidation,
      schema: { tags, querystring: statementCategorySummaryQuery, response: { 200: statementCategorySummaryResponse } },
    },
    controller.makeRunHandler('statement_category_summary'),
  );
  app.get(
    '/reports/interest-charges-summary',
    {
      config: { requiredPermission: 'reports.view' },
      preValidation,
      schema: { tags, querystring: interestChargesSummaryQuery, response: { 200: interestChargesSummaryResponse } },
    },
    controller.makeRunHandler('interest_charges_summary'),
  );
  // T-6705: the GST registers.
  app.get(
    '/reports/rcm-register',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: rcmRegisterQuery, response: { 200: rcmRegisterResponse } } },
    controller.makeRunHandler('rcm_register'),
  );
  app.get(
    '/reports/itc-register',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: itcRegisterQuery, response: { 200: itcRegisterResponse } } },
    controller.makeRunHandler('itc_register'),
  );
  app.get(
    '/reports/gst-payment-register',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: gstPaymentRegisterQuery, response: { 200: gstPaymentRegisterResponse } } },
    controller.makeRunHandler('gst_payment_register'),
  );
};
