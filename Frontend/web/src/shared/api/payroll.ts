import { employeeDetail, employeeView, paginated, payrollReport, payrollRunDetail, payrollRunView, payrollSettingsView, payslipDetail, recordIdParams } from '@books/shared';
import type {
  EmployeeBody,
  EmployeePayBody,
  EmployeeUpdateBody,
  PayrollPaymentBody,
  PayrollReportQuery,
  PayrollRunBody,
  PayrollSettingsBody,
  PayslipUpdateBody,
  ReasonBody,
} from '@books/shared';
import { z } from 'zod';

import { moduleGet, moduleSend } from './module-client.js';

export interface EmployeeListParams {
  page: number;
  pageSize: number;
  search?: string | undefined;
  status: string;
}
export const getPayrollSettings = (signal?: AbortSignal) => moduleGet('/payroll/settings', payrollSettingsView, {}, signal);
export const savePayrollSettings = (body: PayrollSettingsBody) => moduleSend('PUT', '/payroll/settings', payrollSettingsView, body);
export const getPayrollReport = (query: PayrollReportQuery, signal?: AbortSignal) => moduleGet('/payroll/report', payrollReport, query, signal);
export const listEmployees = (query: EmployeeListParams, signal?: AbortSignal) => moduleGet('/payroll/employees', paginated(employeeView), query, signal);
export const getEmployee = (id: string, signal?: AbortSignal) => moduleGet(`/payroll/employees/${id}`, employeeDetail, {}, signal);
export const createEmployee = (body: EmployeeBody) => moduleSend('POST', '/payroll/employees', employeeDetail, body);
export const updateEmployee = (id: string, body: EmployeeUpdateBody) => moduleSend('PUT', `/payroll/employees/${id}`, employeeDetail, body);
export const setEmployeePay = (id: string, body: EmployeePayBody) => moduleSend('POST', `/payroll/employees/${id}/pay`, employeeDetail, body);
export const listPayRuns = (signal?: AbortSignal) => moduleGet('/payroll/runs', z.object({ data: z.array(payrollRunView) }), {}, signal);
export const getPayRun = (id: string, signal?: AbortSignal) => moduleGet(`/payroll/runs/${id}`, payrollRunDetail, {}, signal);
export const createPayRun = (body: PayrollRunBody) => moduleSend('POST', '/payroll/runs', payrollRunDetail, body);
export const refreshPayRun = (id: string, version: number) => moduleSend('POST', `/payroll/runs/${id}/refresh`, payrollRunDetail, { version });
export const cancelPayRun = (id: string, version: number) => moduleSend('POST', `/payroll/runs/${id}/cancel`, recordIdParams, { version });
export const approvePayRun = (id: string, version: number) => moduleSend('POST', `/payroll/runs/${id}/approve`, payrollRunDetail, { version });
export const reopenPayRun = (id: string, body: ReasonBody) => moduleSend('POST', `/payroll/runs/${id}/reopen`, payrollRunDetail, body);
export const recordPayrollPayment = (id: string, body: PayrollPaymentBody) => moduleSend('POST', `/payroll/runs/${id}/payments`, payrollRunDetail, body);
export const undoPayrollPayment = (paymentId: string, body: ReasonBody) => moduleSend('POST', `/payroll/payments/${paymentId}/undo`, payrollRunDetail, body);
export const getPayslip = (id: string, signal?: AbortSignal) => moduleGet(`/payroll/slips/${id}`, payslipDetail, {}, signal);
export const updatePayslip = (id: string, body: PayslipUpdateBody) => moduleSend('PUT', `/payroll/slips/${id}`, payrollRunDetail, body);
