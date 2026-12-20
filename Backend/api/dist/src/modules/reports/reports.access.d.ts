import type { ReportKey } from '@books/shared';
import type { ReportAction, ReportCaller } from './reports.types.js';
import { type PermissionKey } from '../../db/seeds/permission-matrix.js';
/**
 * T-1701 D3 - THE one place report access is decided (and the one place Q-RPT-01's answer lands). Each list is an
 * ALL-OF set. Nothing here grants anything: a role that holds none of these keys sees no reports. Sales User: sales and receivables rows only (they hold no other source key); Store User: stock rows only.
 */
type Row = {
    view: PermissionKey[];
    export: PermissionKey[];
    print: PermissionKey[];
};
export declare const REPORT_ACCESS: Record<ReportKey, Row>;
/** Fail-closed: an unknown key or an empty held set has no row to satisfy, so the answer is false. */
export declare function missingKey(caller: ReportCaller, key: ReportKey, action: ReportAction, params?: {
    side?: string;
}): PermissionKey | null;
/** The only check helper (D3). */
export declare function canAccess(caller: ReportCaller, key: ReportKey, action: ReportAction, params?: {
    side?: string;
}): boolean;
export {};
