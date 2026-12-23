import {
  employeeBody,
  employeeDetail,
  employeeListQuery,
  employeePayBody,
  employeeUpdateBody,
  employeeView,
  paginated,
  payrollPaymentBody,
  payrollReport,
  payrollReportQuery,
  payrollRunBody,
  payrollRunDetail,
  payrollRunView,
  payrollSettingsBody,
  payrollSettingsView,
  payslipDetail,
  payslipUpdateBody,
  reasonBody,
  recordIdParams,
  versionBody,
} from '@books/shared';
import { z } from 'zod';

import * as controller from './payroll.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** Payroll, under `/api/v1/payroll`. Every route needs the company switch and names its permission literally. */
export const payrollRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['payroll'];
  const preValidation = controller.guard;
  const params = recordIdParams;
  const run = { 200: payrollRunDetail };

  app.get('/payroll/settings', { config: { requiredPermission: 'payroll.view' }, preValidation, schema: { tags, response: { 200: payrollSettingsView } } }, controller.getSettings);
  app.put('/payroll/settings', { config: { requiredPermission: 'payroll.approve' }, preValidation, schema: { tags, body: payrollSettingsBody, response: { 200: payrollSettingsView } } }, controller.saveSettings);
  app.get('/payroll/report', { config: { requiredPermission: 'payroll.view' }, preValidation, schema: { tags, querystring: payrollReportQuery, response: { 200: payrollReport } } }, controller.report);

  app.get('/payroll/employees', { config: { requiredPermission: 'payroll.view' }, preValidation, schema: { tags, querystring: employeeListQuery, response: { 200: paginated(employeeView) } } }, controller.listEmployees);
  app.post('/payroll/employees', { config: { requiredPermission: 'payroll.create' }, preValidation, schema: { tags, body: employeeBody, response: { 201: employeeDetail } } }, controller.createEmployee);
  app.get('/payroll/employees/:id', { config: { requiredPermission: 'payroll.view' }, preValidation, schema: { tags, params, response: { 200: employeeDetail } } }, controller.getEmployee);
  app.put('/payroll/employees/:id', { config: { requiredPermission: 'payroll.edit' }, preValidation, schema: { tags, params, body: employeeUpdateBody, response: { 200: employeeDetail } } }, controller.updateEmployee);
  app.post('/payroll/employees/:id/pay', { config: { requiredPermission: 'payroll.edit' }, preValidation, schema: { tags, params, body: employeePayBody, response: { 200: employeeDetail } } }, controller.setPay);

  app.get('/payroll/runs', { config: { requiredPermission: 'payroll.view' }, preValidation, schema: { tags, response: { 200: z.object({ data: z.array(payrollRunView) }) } } }, controller.listRuns);
  app.post('/payroll/runs', { config: { requiredPermission: 'payroll.create' }, preValidation, schema: { tags, body: payrollRunBody, response: { 201: payrollRunDetail } } }, controller.createRun);
  app.get('/payroll/runs/:id', { config: { requiredPermission: 'payroll.view' }, preValidation, schema: { tags, params, response: run } }, controller.getRun);
  app.post('/payroll/runs/:id/refresh', { config: { requiredPermission: 'payroll.edit' }, preValidation, schema: { tags, params, body: versionBody, response: run } }, controller.refreshRun);
  app.post('/payroll/runs/:id/cancel', { config: { requiredPermission: 'payroll.edit' }, preValidation, schema: { tags, params, body: versionBody, response: { 200: recordIdParams } } }, controller.cancelRun);
  app.post('/payroll/runs/:id/approve', { config: { requiredPermission: 'payroll.approve' }, preValidation, schema: { tags, params, body: versionBody, response: run } }, controller.approveRun);
  app.post('/payroll/runs/:id/reopen', { config: { requiredPermission: 'payroll.approve' }, preValidation, schema: { tags, params, body: reasonBody, response: run } }, controller.reopenRun);
  app.post('/payroll/runs/:id/payments', { config: { requiredPermission: 'payroll.approve' }, preValidation, schema: { tags, params, body: payrollPaymentBody, response: run } }, controller.pay);
  app.post('/payroll/payments/:id/undo', { config: { requiredPermission: 'payroll.approve' }, preValidation, schema: { tags, params, body: reasonBody, response: run } }, controller.undoPayment);
  app.get('/payroll/slips/:id', { config: { requiredPermission: 'payroll.view' }, preValidation, schema: { tags, params, response: { 200: payslipDetail } } }, controller.getSlip);
  app.put('/payroll/slips/:id', { config: { requiredPermission: 'payroll.edit' }, preValidation, schema: { tags, params, body: payslipUpdateBody, response: run } }, controller.updateSlip);
};
