import { dashboardBusinessRoutes } from './dashboard.business.routes.js';
import { dashboardChartsRoutes } from './dashboard.charts.routes.js';
import { dashboardInsightsRoutes } from './dashboard.insights.routes.js';
import { dashboardPracticeRoutes } from './dashboard.practice.routes.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** Dashboard module (M10) entry: later tickets register their route files here (T-2702, T-2703, T-2704). */
export const dashboardRoutes: FastifyPluginAsyncZod = async (app) => {
  await app.register(dashboardBusinessRoutes);
  await app.register(dashboardInsightsRoutes);
  await app.register(dashboardPracticeRoutes);
  await app.register(dashboardChartsRoutes);
};
