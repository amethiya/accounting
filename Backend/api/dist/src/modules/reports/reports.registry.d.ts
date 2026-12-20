import type { ReportKey } from '@books/shared';
import type { z } from 'zod';
import type { ReportDefinition } from './reports.types.js';
export declare function defineReport<S extends z.ZodTypeAny, R>(def: ReportDefinition<S, R>): ReportDefinition<S, R>;
export declare function registerReport<S extends z.ZodTypeAny, R>(def: ReportDefinition<S, R>): void;
export declare function getReport(key: ReportKey): ReportDefinition | undefined;
/** Registered definitions in catalogue (D4) order. */
export declare function listReports(): ReportDefinition[];
