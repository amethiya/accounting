import { PROFIT_FIGURE_KEYS } from '@books/shared';
import type { DashboardChartKey } from '@books/shared';

import type { ChartColor } from '../../shared/ui/index.js';

/**
 * How each dashboard chart looks and which page it opens. To add a chart: its key in `packages/shared/src/dashboard/charts.ts`,
 * its figures in `dashboard.charts.service.ts` on the server, one line here, and its words under `charts` in `dashboard.json`.
 */
export interface ChartLook {
  form: 'columns' | 'bars' | 'stackedBars' | 'line' | 'donut';
  /** A colour per series (per row for a donut) where the standard order does not say enough. */
  colors?: Record<string, ChartColor>;
  link: {
    to: string;
    /** Without all of these the page would not open, so the link is left out. */
    needs: readonly string[];
    /** Open the page on the chart's own dates. */
    withDates?: boolean;
  };
}

const REPORTS = ['reports.view'] as const;
const PROFIT = ['reports.view', ...PROFIT_FIGURE_KEYS] as const;

export const CHART_LOOKS: Record<DashboardChartKey, ChartLook> = {
  // One company's books
  salesVsLastYear: { form: 'line', link: { to: '/reports/sales-register', needs: REPORTS, withDates: true } },
  profitByMonth: { form: 'line', link: { to: '/reports/profit-and-loss', needs: PROFIT } },
  moneyInOut: { form: 'columns', colors: { moneyIn: 'success', moneyOut: 'danger' }, link: { to: '/reports/cash-flow', needs: PROFIT } },
  moneyDue: { form: 'columns', colors: { toReceive: 'success', toPay: 'danger' }, link: { to: '/outstanding/receivables', needs: ['reports.view', 'sales.view'] } },
  cashPlan: { form: 'line', colors: { lowestBalance: 'chart1', limit: 'danger' }, link: { to: '/banking/cash-plan', needs: ['banking.view'] } },
  topCustomers: { form: 'bars', link: { to: '/reports/customer-summary', needs: REPORTS, withDates: true } },
  slowPayers: { form: 'bars', colors: { overdue: 'danger' }, link: { to: '/outstanding/receivables', needs: ['reports.view', 'sales.view'] } },
  gstByMonth: { form: 'columns', link: { to: '/gst', needs: ['gst.view'] } },
  salesByState: { form: 'bars', link: { to: '/reports/sales-register', needs: REPORTS, withDates: true } },
  paymentModes: {
    form: 'donut',
    colors: { cash: 'chart1', upi: 'chart2', bank_transfer: 'chart3', card: 'chart4', cheque: 'chart5', other: 'chart6' },
    link: { to: '/banking/receipts', needs: ['banking.view'] },
  },
  stockValue: { form: 'bars', link: { to: '/inventory/reports/valuation', needs: ['inventory.view'] } },
  // An accounting firm's own work
  returnsProgress: {
    form: 'stackedBars',
    colors: { filed: 'success', prepared: 'chart3', notStarted: 'chart2', late: 'danger' },
    link: { to: '/practice/gst', needs: ['company.view'] },
  },
  workDue: { form: 'columns', link: { to: '/practice/tasks', needs: ['tasks.view'] } },
  workByPerson: { form: 'stackedBars', colors: { onTime: 'chart1', late: 'danger' }, link: { to: '/practice/tasks', needs: ['tasks.view'] } },
  documentsApproved: { form: 'columns', link: { to: '/practice/review', needs: ['company.view'] } },
  busiestClients: { form: 'bars', link: { to: '/practice/clients', needs: ['company.view'] } },
};
