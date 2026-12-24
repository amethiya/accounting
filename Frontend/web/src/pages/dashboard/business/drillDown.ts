import { PROFIT_FIGURE_KEYS } from '@books/shared';
import type { BillBucket } from '@books/shared';

import { useAllPermissions } from '../../../shared/hooks/useAllPermissions.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';

/** The report each dashboard tile opens (T-2711 D6). One place, so a route rename is a one-line change. */
export type DrillTarget = 'sales' | 'purchases' | 'expenses' | 'cashBank' | 'receivables' | 'payables';

export interface DateWindow {
  dateFrom: string;
  dateTo: string;
}

const REGISTER_PATH: Record<'sales' | 'purchases' | 'expenses', string> = {
  sales: '/reports/sales-register',
  purchases: '/reports/purchase-register',
  expenses: '/reports/expense-register',
};

/** First and last calendar day of a `YYYY-MM` month, as ISO dates (string work only). */
export function monthWindow(month: string): DateWindow {
  const [year = 0, mon = 1] = month.split('-').map((part) => Number.parseInt(part, 10));
  const lastDay = new Date(year, mon, 0).getDate();
  return {
    dateFrom: `${month}-01`,
    dateTo: `${month}-${String(lastDay).padStart(2, '0')}`,
  };
}

function withRange(path: string, window: DateWindow): string {
  return `${path}?dateFrom=${window.dateFrom}&dateTo=${window.dateTo}`;
}

/** Ageing bucket keys on the dashboard, mapped to the outstanding page's `bucket` filter (bill view). */
export function outstandingLink(side: 'receivables' | 'payables', bucket?: BillBucket): string {
  return bucket ? `/outstanding/${side}?view=bill&bucket=${bucket}` : `/outstanding/${side}`;
}

export interface DrillDownLinks {
  /** A register or book link carrying the period's range, or `null` when the viewer cannot open that route. */
  forPeriod: (target: DrillTarget, window: DateWindow) => string | null;
  /** The trend card's register link for a window, `null` when not visible. */
  register: (series: 'sales' | 'purchases' | 'expenses', window: DateWindow) => string | null;
  outstanding: (side: 'receivables' | 'payables', bucket?: BillBucket) => string | null;
}

/**
 * Links are produced only when the target route is visible to the viewer (fail closed; the server still enforces).
 * Registers need `reports.view`; the outstanding pages need `reports.view` plus the matching sales or purchase key.
 */
export function useDrillDown(): DrillDownLinks {
  const canReports = usePermission('reports.view');
  const canSales = usePermission('sales.view');
  const canPurchase = usePermission('purchase.view');
  const canAccounting = usePermission('accounting.view');

  const register: DrillDownLinks['register'] = (series, window) => (canReports ? withRange(REGISTER_PATH[series], window) : null);
  return {
    register,
    forPeriod: (target, window) => {
      switch (target) {
        case 'sales':
        case 'purchases':
        case 'expenses':
          return register(target, window);
        case 'cashBank':
          if (canReports) return withRange('/reports/cash-book', window);
          return canAccounting ? '/accounting/ledgers' : null;
        case 'receivables':
          return canReports && canSales ? outstandingLink('receivables') : null;
        case 'payables':
          return canReports && canPurchase ? outstandingLink('payables') : null;
      }
    },
    outstanding: (side, bucket) => {
      const allowed = canReports && (side === 'receivables' ? canSales : canPurchase);
      return allowed ? outstandingLink(side, bucket) : null;
    },
  };
}

export type TopListKind = 'customers' | 'items' | 'suppliers' | 'expenses';

const TOP_REPORT_PATH: Record<TopListKind, string> = {
  customers: '/reports/customer-summary',
  items: '/reports/item-wise-sales',
  suppliers: '/reports/supplier-summary',
  expenses: '/reports/expense-category-summary',
};

export interface TopListLinks {
  /** The "View report" link for a list, carrying the dashboard's range. */
  report: (kind: TopListKind, window: DateWindow) => string | null;
  /** A customer or supplier row: the party statement when that report is visible, else the summary report. */
  party: (kind: 'customers' | 'suppliers', partyId: string, window: DateWindow) => string | null;
}

/** Links for the top-lists and expense cards (T-2712 D1, D2). Same fail-closed rule: no link when the report is not visible. */
export function useTopListLinks(): TopListLinks {
  const canReports = usePermission('reports.view');
  // The party statement shows profit-level figures, so it needs the same keys as its route.
  const canStatement = useAllPermissions(['reports.view', ...PROFIT_FIGURE_KEYS]);
  const report: TopListLinks['report'] = (kind, window) => (canReports ? withRange(TOP_REPORT_PATH[kind], window) : null);
  return {
    report,
    party: (kind, partyId, window) =>
      canStatement ? `${withRange('/reports/party-statement', window)}&partyId=${encodeURIComponent(partyId)}` : report(kind, window),
  };
}
