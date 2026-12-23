import type { EmployeeBody, EmployeeListQuery, EmployeePayBody, EmployeeUpdateBody, PayrollPaymentBody, PayrollReportQuery, PayrollRunBody, PayrollSettingsBody, PayslipUpdateBody, ReasonBody, VersionBody } from '@books/shared';

import * as service from './payroll.service.js';
import { HTTP_STATUS } from '../../common/http.js';
import { action, featureGuard } from '../../common/module-kit.js';

/** HTTP translation for payroll. No business rule lives here. */
interface Id {
  id: string;
}
export const guard = featureGuard('payroll');

export const getSettings = action((ctx) => service.getSettings(ctx));
export const saveSettings = action<unknown, unknown, PayrollSettingsBody>((ctx, { body }) => service.saveSettings(ctx, body));
export const listEmployees = action<unknown, EmployeeListQuery>((ctx, { query }) => service.listEmployees(ctx, query));
export const getEmployee = action<Id>((ctx, { params }) => service.getEmployee(ctx, params.id));
export const createEmployee = action<unknown, unknown, EmployeeBody>((ctx, { body }) => service.createEmployee(ctx, body), HTTP_STATUS.CREATED);
export const updateEmployee = action<Id, unknown, EmployeeUpdateBody>((ctx, { params, body }) => service.updateEmployee(ctx, params.id, body));
export const setPay = action<Id, unknown, EmployeePayBody>((ctx, { params, body }) => service.setPay(ctx, params.id, body));
export const listRuns = action((ctx) => service.listRuns(ctx));
export const getRun = action<Id>((ctx, { params }) => service.getRun(ctx, params.id));
export const createRun = action<unknown, unknown, PayrollRunBody>((ctx, { body }) => service.createRun(ctx, body.month), HTTP_STATUS.CREATED);
export const refreshRun = action<Id, unknown, VersionBody>((ctx, { params, body }) => service.refreshRun(ctx, params.id, body.version));
export const cancelRun = action<Id, unknown, VersionBody>((ctx, { params, body }) => service.cancelRun(ctx, params.id, body.version));
export const approveRun = action<Id, unknown, VersionBody>((ctx, { params, body }) => service.approveRun(ctx, params.id, body.version));
export const reopenRun = action<Id, unknown, ReasonBody>((ctx, { params, body }) => service.reopenRun(ctx, params.id, body));
export const pay = action<Id, unknown, PayrollPaymentBody>((ctx, { params, body }) => service.pay(ctx, params.id, body));
export const undoPayment = action<Id, unknown, ReasonBody>((ctx, { params, body }) => service.undoPayment(ctx, params.id, body));
export const getSlip = action<Id>((ctx, { params }) => service.getSlip(ctx, params.id));
export const updateSlip = action<Id, unknown, PayslipUpdateBody>((ctx, { params, body }) => service.updateSlip(ctx, params.id, body));
export const report = action<unknown, PayrollReportQuery>((ctx, { query }) => service.report(ctx, query));
