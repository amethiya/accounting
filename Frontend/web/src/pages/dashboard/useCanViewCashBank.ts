import { PROFIT_VIEW_KEYS } from '@books/shared';

import { useAllPermissions } from '../../shared/hooks/useAllPermissions.js';
import { usePermission } from '../../shared/hooks/usePermission.js';

/**
 * Whether the cash and bank card may show. The ledger-balances endpoint needs reports.view and the profit-figure keys;
 * without all of them the card stays hidden (fail closed).
 */
export function useCanViewCashBank(): boolean {
  const canViewBooks = usePermission('accounting.view');
  const canViewReports = useAllPermissions(PROFIT_VIEW_KEYS);
  return canViewBooks && canViewReports;
}
