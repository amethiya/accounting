import { loanBody, loanDetail, loanInterestQuery, loanInterestReport, loanListQuery, loanRateBody, loanRepaymentBody, loanSummary, loanUpdateBody, loanView, paginated, reasonBody, recordIdParams } from '@books/shared';
import { z } from 'zod';

import * as controller from './loans.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** Loans, under `/api/v1/loans`. Every route needs the company switch and names its permission literally. */
export const loansRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['loans'];
  const preValidation = controller.guard;
  const params = recordIdParams;

  app.get('/loans/summary', { config: { requiredPermission: 'loans.view' }, preValidation, schema: { tags, response: { 200: loanSummary } } }, controller.summary);
  app.get('/loans/interest', { config: { requiredPermission: 'loans.view' }, preValidation, schema: { tags, querystring: loanInterestQuery, response: { 200: loanInterestReport } } }, controller.interest);
  app.get('/loans', { config: { requiredPermission: 'loans.view' }, preValidation, schema: { tags, querystring: loanListQuery, response: { 200: paginated(loanView) } } }, controller.list);
  app.post('/loans', { config: { requiredPermission: 'loans.create' }, preValidation, schema: { tags, body: loanBody, response: { 201: loanDetail } } }, controller.create);
  app.get('/loans/:id', { config: { requiredPermission: 'loans.view' }, preValidation, schema: { tags, params, response: { 200: loanDetail } } }, controller.get);
  app.put('/loans/:id', { config: { requiredPermission: 'loans.edit' }, preValidation, schema: { tags, params, body: loanUpdateBody, response: { 200: loanDetail } } }, controller.update);
  app.post('/loans/:id/repayments', { config: { requiredPermission: 'loans.approve' }, preValidation, schema: { tags, params, body: loanRepaymentBody, response: { 200: loanDetail } } }, controller.repay);
  app.post(
    '/loans/:id/repayments/:repaymentId/undo',
    { config: { requiredPermission: 'loans.delete' }, preValidation, schema: { tags, params: params.extend({ repaymentId: z.string().uuid() }), body: reasonBody, response: { 200: loanDetail } } },
    controller.undoRepayment,
  );
  app.post('/loans/:id/rate', { config: { requiredPermission: 'loans.edit' }, preValidation, schema: { tags, params, body: loanRateBody, response: { 200: loanDetail } } }, controller.changeRate);
};
