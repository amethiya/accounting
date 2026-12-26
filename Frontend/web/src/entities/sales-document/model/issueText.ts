import type { SalesIssue } from '@books/shared';

import { i18n } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { lotWarningText } from '../../../shared/lib/lots.js';
import { formatMoney, formatQuantity } from '../../../shared/lib/money.js';

type Params = Record<string, string | number>;
type DynamicT = (key: string, options?: object) => string;
const dynamicT = i18n.t.bind(i18n) as unknown as DynamicT;

export interface IssueNames {
  item?: ((itemId: string) => string | undefined) | undefined;
  godown?: ((godownId: string) => string | undefined) | undefined;
}

const money = (v: string | number | undefined): string => {
  try {
    return formatMoney(String(v ?? '0'));
  } catch {
    return String(v ?? '');
  }
};

/**
 * The words for a problem on a sales document. A warning code reads from `sales:warning.<CODE>` with its money,
 * quantity and date params formatted (T-1311 D6); a blocking reason reads from `errors:reason.<CODE>` with the
 * server's params (`lineNo`, `remaining`). A code with no entry reads as the generic wording, never the raw code,
 * and the server's English message is never shown.
 */
export function salesIssueText(issue: SalesIssue, names?: IssueNames): string {
  const p: Params = { ...(issue.params ?? {}) };
  if (issue.lineNo !== undefined && p['lineNo'] === undefined) p['lineNo'] = issue.lineNo;
  const aboutLots = lotWarningText(issue.code, p);
  if (aboutLots) return aboutLots;
  const warningKey = `sales:warning.${issue.code}`;
  if (i18n.exists(warningKey)) {
    switch (issue.code) {
      case 'SALES_CREDIT_LIMIT_EXCEEDED':
        return dynamicT(warningKey, { limit: money(p['limit']), outstanding: money(p['outstanding']), total: money(p['total']) });
      case 'ENTRY_CUSTOMER_OVERDUE':
        return dynamicT(warningKey, { count: p['count'], amount: money(p['amount']), since: p['since'] ? formatDate(String(p['since'])) : '' });
      case 'STOCK_GOES_NEGATIVE':
        return dynamicT(warningKey, {
          item: names?.item?.(String(p['itemId'])) ?? dynamicT('sales:warning.anItem'),
          godown: names?.godown?.(String(p['godownId'])) ?? dynamicT('sales:warning.aGodown'),
          quantity: formatQuantity(String(p['quantity'] ?? '0')),
          date: p['date'] ? formatDate(String(p['date'])) : '',
        });
      case 'SALES_GSTIN_STATE_MISMATCH':
        return dynamicT(warningKey, { gstinState: String(p['gstinState'] ?? ''), stateCode: String(p['stateCode'] ?? '') });
      case 'SALES_QUOTATION_EXPIRED':
        return dynamicT(warningKey, { validUntil: p['validUntil'] ? formatDate(String(p['validUntil'])) : '' });
      case 'SALES_CONVERSION_EXCEEDS_REMAINING':
        return dynamicT(warningKey, { ...p, remaining: formatQuantity(String(p['remaining'] ?? '0')) });
      default:
        return dynamicT(warningKey, p);
    }
  }
  const reasonKey = `errors:reason.${issue.code}`;
  if (i18n.exists(reasonKey, p)) return dynamicT(reasonKey, p);
  return dynamicT('sales:warning.unknown');
}
