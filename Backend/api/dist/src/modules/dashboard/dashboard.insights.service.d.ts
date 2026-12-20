import type { BusinessAlertsView, BusinessTopQuery, BusinessTopView } from '@books/shared';
import type { DashboardCaller, DashboardCtx } from './dashboard.types.js';
export declare function businessTop(ctx: DashboardCtx, caller: DashboardCaller, q: BusinessTopQuery): Promise<BusinessTopView>;
export declare function businessAlerts(ctx: DashboardCtx, caller: DashboardCaller): Promise<BusinessAlertsView>;
