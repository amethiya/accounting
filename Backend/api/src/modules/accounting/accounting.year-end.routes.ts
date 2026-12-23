import { carryForwardView, closeYearBody, reopenYearBody, yearEndOverview } from '@books/shared';

import { companyGuard } from './accounting.controller.js';
import { idParams } from './accounting.schema.js';
import * as controller from './accounting.year-end.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** T-2001 / T-2002: year-end closing, under `/api/v1/accounting/financial-years/:id`. Same guards as `accountingRoutes`. */
export const accountingYearEndRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['accounting'];
  const preValidation = companyGuard;

  app.get(
    '/accounting/financial-years/:id/year-end',
    {
      config: { requiredPermission: 'accounting.view' },
      preValidation,
      schema: { tags, summary: 'What closing this year needs and will do', params: idParams, response: { 200: yearEndOverview } },
    },
    controller.getOverview,
  );

  app.post(
    '/accounting/financial-years/:id/close',
    {
      config: { requiredPermission: 'accounting.approve' },
      preValidation,
      schema: { tags, summary: 'Close a financial year', params: idParams, body: closeYearBody, response: { 200: yearEndOverview } },
    },
    controller.closeYear,
  );

  app.post(
    '/accounting/financial-years/:id/reopen',
    {
      config: { requiredPermission: 'accounting.approve' },
      preValidation,
      schema: { tags, summary: 'Reopen the latest closed year', params: idParams, body: reopenYearBody, response: { 200: yearEndOverview } },
    },
    controller.reopenYear,
  );

  app.get(
    '/accounting/financial-years/:id/carry-forward',
    {
      config: { requiredPermission: 'accounting.view' },
      preValidation,
      schema: { tags, summary: "A closed year's closing balances against the next year's opening", params: idParams, response: { 200: carryForwardView } },
    },
    controller.getCarryForward,
  );
};
