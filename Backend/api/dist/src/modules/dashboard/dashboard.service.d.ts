import type { BusinessSummaryQuery, BusinessSummaryView, BusinessTrendsQuery, BusinessTrendsView } from '@books/shared';
import { Decimal } from 'decimal.js';
import type { DashboardCaller, DashboardCtx } from './dashboard.types.js';
/** `(current - previous) / |previous| x 100`, one decimal; null when the previous figure is 0 (D5). */
export declare function changePct(current: Decimal, previous: Decimal): string | null;
export declare function businessSummary(ctx: DashboardCtx, caller: DashboardCaller, q: BusinessSummaryQuery): Promise<BusinessSummaryView>;
export declare function businessTrends(ctx: DashboardCtx, caller: DashboardCaller, q: BusinessTrendsQuery): Promise<BusinessTrendsView>;
