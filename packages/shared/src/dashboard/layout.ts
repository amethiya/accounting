import { z } from 'zod';

import { BUSINESS_CHART_KEYS, PRACTICE_CHART_KEYS } from './charts.js';

/** T-2732 - which cards a person sees on each dashboard, and in which order. One choice per person, the same for every client. */

export const DASHBOARDS = ['business', 'practice'] as const;
export const dashboardName = z.enum(DASHBOARDS);
export type DashboardName = z.infer<typeof dashboardName>;

export const BUSINESS_WIDGET_KEYS = [...BUSINESS_CHART_KEYS, 'trend', 'ageing', 'topLists', 'expenses', 'gstReturn', 'notices', 'taxDeducted', 'smallSuppliers'] as const;
export type BusinessWidgetKey = (typeof BUSINESS_WIDGET_KEYS)[number];
export const PRACTICE_WIDGET_KEYS = [...PRACTICE_CHART_KEYS, 'reviewAge', 'clientHealth', 'notices'] as const;
export type PracticeWidgetKey = (typeof PRACTICE_WIDGET_KEYS)[number];
export type DashboardWidgetKey = BusinessWidgetKey | PracticeWidgetKey;

export interface DashboardWidgetChoice<K extends string = DashboardWidgetKey> {
  key: K;
  shown: boolean;
}

/** The standard dashboards: what a person sees before choosing anything. */
export const DEFAULT_DASHBOARD_LAYOUT: {
  business: DashboardWidgetChoice<BusinessWidgetKey>[];
  practice: DashboardWidgetChoice<PracticeWidgetKey>[];
} = {
  business: [
    { key: 'salesVsLastYear', shown: true },
    { key: 'profitByMonth', shown: true },
    { key: 'moneyInOut', shown: true },
    { key: 'moneyDue', shown: true },
    { key: 'cashPlan', shown: true },
    { key: 'topCustomers', shown: true },
    { key: 'slowPayers', shown: true },
    { key: 'trend', shown: true },
    { key: 'ageing', shown: true },
    { key: 'topLists', shown: true },
    { key: 'expenses', shown: true },
    { key: 'gstReturn', shown: true },
    { key: 'notices', shown: true },
    { key: 'taxDeducted', shown: true },
    { key: 'smallSuppliers', shown: true },
    { key: 'gstByMonth', shown: false },
    { key: 'salesByState', shown: false },
    { key: 'paymentModes', shown: false },
    { key: 'stockValue', shown: false },
  ],
  practice: [
    { key: 'clientHealth', shown: true },
    { key: 'returnsProgress', shown: true },
    { key: 'workDue', shown: true },
    { key: 'workByPerson', shown: true },
    { key: 'reviewAge', shown: true },
    { key: 'documentsApproved', shown: true },
    { key: 'busiestClients', shown: true },
    { key: 'notices', shown: true },
  ],
};

/**
 * The saved choice laid over the standard one. A card added to the product after the person saved comes last, with its
 * standard on or off; a card that no longer exists is dropped.
 */
export function resolveDashboardLayout<K extends string>(standard: DashboardWidgetChoice<K>[], saved: DashboardWidgetChoice<string>[]): DashboardWidgetChoice<K>[] {
  const known = new Set<string>(standard.map((w) => w.key));
  const chosen = saved.filter((w): w is DashboardWidgetChoice<K> => known.has(w.key));
  const seen = new Set<string>(chosen.map((w) => w.key));
  return [...chosen, ...standard.filter((w) => !seen.has(w.key))];
}

const choice = z.object({ key: z.enum([...BUSINESS_WIDGET_KEYS, ...PRACTICE_WIDGET_KEYS]), shown: z.boolean() });

export const dashboardLayoutParams = z.object({ dashboard: dashboardName });
export const dashboardLayoutView = z.object({ widgets: z.array(choice), isStandard: z.boolean() });
export type DashboardLayoutView = z.infer<typeof dashboardLayoutView>;
/** An empty list puts the standard dashboard back. */
export const updateDashboardLayoutBody = z.object({ widgets: z.array(choice).max(50) });
export type UpdateDashboardLayoutBody = z.infer<typeof updateDashboardLayoutBody>;
