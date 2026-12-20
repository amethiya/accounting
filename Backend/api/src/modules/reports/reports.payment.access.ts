import type { ReportCaller } from './reports.types.js';
import { AppError } from '../../common/errors.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';

/**
 * T-1712 D7/D8: the second (and third) keys of the payment-tracking routes. The route declares one key literally;
 * the rest are checked here, all-of, fail-closed: the first one the caller lacks is the 403's `permission`.
 */
export function requireKeys(caller: ReportCaller, keys: readonly PermissionKey[]): void {
  for (const key of keys) {
    if (!caller.permissions.has(key)) throw new AppError('RBAC_PERMISSION_MISSING', { permission: key });
  }
}

export const SIDE_VIEW_KEY = { receivable: 'sales.view', payable: 'purchase.view' } as const satisfies Record<string, PermissionKey>;
export const SIDE_EDIT_KEY = { receivable: 'sales.edit', payable: 'purchase.edit' } as const satisfies Record<string, PermissionKey>;
