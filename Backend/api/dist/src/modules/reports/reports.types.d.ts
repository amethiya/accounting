import type { ReportKey, ReportTable } from '@books/shared';
import type { PoolClient } from 'pg';
import type { z } from 'zod';
import type { AdmissionVia } from '../../common/context.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
/**
 * The caller of a report: who, in which company, holding which permissions (resolved against the ADMITTING
 * assignment, T-0601 D4). `permissions` is the only input to `reports.access.ts`.
 */
export interface ReportCaller {
    userId: string;
    permissions: ReadonlySet<PermissionKey>;
}
export interface ReportCtx {
    client: PoolClient;
    companyId: string;
    actor: {
        userId: string;
        ip?: string;
        requestId?: string;
    };
    /** How the caller was admitted (T-0601 D2); definitions that call a module needing a review context (banking) build it from this. */
    via?: AdmissionVia | null;
}
export interface ReportRunOptions {
    /** Export paging off: return every row. */
    export?: boolean;
}
export type ReportAction = 'view' | 'export' | 'print';
/**
 * T-1701 D2. `run` returns the same typed data the module's own JSON endpoint returns, by calling the owning
 * module's service. T-1702 D3: with `{ export: true }` it returns every row (paging off) and throws
 * `REPORTS_EXPORT_TOO_LARGE` past `EXPORT_ROW_LIMIT`. `toTable` (T-1702 D1) turns that data into the neutral
 * report table; it may read names through other modules' public services but never writes.
 */
export interface ReportDefinition<S extends z.ZodTypeAny = z.ZodTypeAny, R = unknown> {
    key: ReportKey;
    params: S;
    run: (ctx: ReportCtx, params: z.infer<S>, caller: ReportCaller, opts?: ReportRunOptions) => Promise<R>;
    /** Absent until the report's ticket adds it: such a report answers `REPORTS_NOT_AVAILABLE` on export. */
    toTable?: (ctx: ReportCtx, data: R, params: z.infer<S>) => Promise<ReportTable>;
}
