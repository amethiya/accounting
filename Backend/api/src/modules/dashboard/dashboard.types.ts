import type { DashboardTileKey } from '@books/shared';

import type { ReportCaller, ReportCtx } from '../reports/reports.types.js';

/** The context a dashboard call runs in: the same shape the report services take. */
export type DashboardCtx = ReportCtx;
export type DashboardCaller = ReportCaller;
export type VisibleTiles = ReadonlySet<DashboardTileKey>;
