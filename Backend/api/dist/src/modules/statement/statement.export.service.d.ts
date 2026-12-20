import { type StatementExportAllQuery, type StatementExportQuery } from '@books/shared';
import type { PoolClient } from 'pg';
import type { Actor } from './statement.types.js';
import type { TenancyContext } from '../../common/context.js';
/**
 * Party-ledger export (T-0404, M2-D17). Synchronous and fully in memory: a
 * failure is a proper JSON error, never a truncated file. Every total is
 * computed here with decimal.js; the workbook contains no formulas.
 */
export interface ExportFile {
    body: Buffer | string;
    filename: string;
    contentType: string;
}
export declare function exportParty(client: PoolClient, companyId: string, actor: Actor, tenancy: TenancyContext, partyId: string, query: StatementExportQuery): Promise<ExportFile>;
export declare function exportAllParties(client: PoolClient, companyId: string, actor: Actor, tenancy: TenancyContext, query: StatementExportAllQuery): Promise<ExportFile>;
