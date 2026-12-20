import type { ReportCaller } from './reports.types.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
/**
 * T-1712 D7/D8: the second (and third) keys of the payment-tracking routes. The route declares one key literally;
 * the rest are checked here, all-of, fail-closed: the first one the caller lacks is the 403's `permission`.
 */
export declare function requireKeys(caller: ReportCaller, keys: readonly PermissionKey[]): void;
export declare const SIDE_VIEW_KEY: {
    readonly receivable: "sales.view";
    readonly payable: "purchase.view";
};
export declare const SIDE_EDIT_KEY: {
    readonly receivable: "sales.edit";
    readonly payable: "purchase.edit";
};
