import { z } from 'zod';

import { DASHBOARD_DEFAULT_PERIOD, dashboardPeriodKey, dashboardPeriodView } from './common.js';

/**
 * T-2702 - business dashboard insights: top lists, alerts and the read-only GST liability snapshot. Money is a
 * NUMERIC decimal string; a section the caller may not see (or that does not apply) is `null`, never zero.
 */

const money = z.string();
const count = z.number().int();

export const DASHBOARD_TOP_LIMIT_MIN = 3;
export const DASHBOARD_TOP_LIMIT_MAX = 10;
export const DASHBOARD_TOP_LIMIT_DEFAULT = 5;

export const businessTopQuery = z.object({
  period: dashboardPeriodKey.default(DASHBOARD_DEFAULT_PERIOD),
  limit: z.coerce.number().int().min(DASHBOARD_TOP_LIMIT_MIN).max(DASHBOARD_TOP_LIMIT_MAX).default(DASHBOARD_TOP_LIMIT_DEFAULT),
});
export type BusinessTopQuery = z.infer<typeof businessTopQuery>;

const topCustomerRow = z.object({ id: z.string().uuid(), name: z.string(), netTotal: money, invoiceCount: count });
const topItemRow = z.object({ id: z.string().uuid(), name: z.string(), netTaxable: money, netQty: z.string(), unit: z.string().nullable() });
const topSupplierRow = z.object({ id: z.string().uuid(), name: z.string(), netTotal: money, billCount: count });
const expenseCategoryRow = z.object({ id: z.string().uuid(), name: z.string(), total: money });

export const businessTopView = z.object({
  period: dashboardPeriodView,
  customers: z.object({ rows: z.array(topCustomerRow), othersNetTotal: money }).nullable(),
  items: z.object({ rows: z.array(topItemRow) }).nullable(),
  suppliers: z.object({ rows: z.array(topSupplierRow), othersNetTotal: money }).nullable(),
  expenseCategories: z.object({ rows: z.array(expenseCategoryRow), othersTotal: money }).nullable(),
  generatedAt: z.string(),
});
export type BusinessTopView = z.infer<typeof businessTopView>;

const countAmount = z.object({ count, amount: money });

export const businessAlertsView = z.object({
  asOf: z.string(),
  overdueReceivables: countAmount.nullable(),
  overduePayables: countAmount.nullable(),
  dueThisWeek: z.object({ receivable: countAmount.nullable(), payable: countAmount.nullable() }).nullable(),
  lowStock: z.object({ count }).nullable(),
  unreconciledBankLines: z.object({ count, accounts: count }).nullable(),
  unassignedStatementLines: z.object({ count }).nullable(),
  generatedAt: z.string(),
});
export type BusinessAlertsView = z.infer<typeof businessAlertsView>;

const heads = z.object({ igst: money, cgst: money, sgst: money, cess: money, total: money });
const returnStatus = z.enum(['open', 'prepared', 'filed']);

export const businessGstSnapshotView = z.discriminatedUnion('registered', [
  z.object({ registered: z.literal(false) }),
  z.object({
    registered: z.literal(true),
    period: z.string(),
    periodLabel: z.string(),
    frequency: z.enum(['monthly', 'quarterly']),
    outputTax: heads,
    itcAvailable: heads,
    cashPayable: money,
    returns: z.object({ gstr1: returnStatus, gstr3b: returnStatus, dueDate3b: z.string(), overdue3b: z.boolean() }),
    generatedAt: z.string(),
  }),
]);
export type BusinessGstSnapshotView = z.infer<typeof businessGstSnapshotView>;
