import type { ReportCaller, ReportCtx } from './reports.types.js';
import type { TenancyContext } from '../../common/context.js';
/**
 * T-1702 - one confirmed, audited export/print path for every registered report. A report's typed data becomes
 * the neutral table (`toTable`), which one writer turns into .xlsx and one template into a branded PDF. The
 * service never decides who may export: it asks `reports.access.ts` (D9), the one place that does.
 */
export type ExportFamily = 'reports' | 'stock';
export type ExportAction = 'export' | 'print';
export interface ExportRequest {
    family: ExportFamily;
    action: ExportAction;
    key: string;
    format: 'xlsx' | 'pdf';
    params: Record<string, unknown>;
    /** Only meaningful for `export`. */
    confirmed: boolean | undefined;
    /** The raw `Accept-Language` header. */
    acceptLanguage: string | undefined;
    tenancy: TenancyContext;
}
export interface ExportFile {
    body: Buffer;
    contentType: string;
    filename: string;
    disposition: 'attachment' | 'inline';
}
export declare function exportReport(ctx: ReportCtx, caller: ReportCaller, req: ExportRequest): Promise<ExportFile>;
