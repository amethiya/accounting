import type { AuditExportRequest } from '@books/shared';
import type { PoolClient } from 'pg';
import type { TenancyContext } from '../../common/context.js';
/**
 * T-4702: the audit log as a CSV or Excel file. Not a registered report (D2): it reuses the report engine's
 * writers only, because the registry is company-scoped and the audit log is also read in platform, partner and
 * CA-firm scope. Rows pass through the same scope filter, RLS and `visibleSummary` as the list (D7).
 */
export declare const AUDIT_EXPORT_ROW_LIMIT = 50000;
export interface AuditExportFile {
    body: Buffer | string;
    contentType: string;
    filename: string;
    rows: number;
}
export interface AuditExportActor {
    userId: string;
    ip: string | undefined;
    requestId: string | undefined;
}
export declare function exportAudit(client: PoolClient, tenancy: TenancyContext, actor: AuditExportActor, request: AuditExportRequest, acceptLanguage: string | undefined): Promise<AuditExportFile>;
