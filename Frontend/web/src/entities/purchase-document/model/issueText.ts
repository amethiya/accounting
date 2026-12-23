import type { PurchaseIssue } from '@books/shared';

import { i18n } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { lotWarningText } from '../../../shared/lib/lots.js';
import { formatMoney, formatQuantity } from '../../../shared/lib/money.js';

type Params = Record<string, string | number>;
type DynamicT = (key: string, options?: object) => string;
const dynamicT = i18n.t.bind(i18n) as unknown as DynamicT;

/** Which document the words are for, where its wording differs from a bill's. */
export type PurchaseIssueContext = 'debit_note';

export interface PurchaseIssueNames {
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
 * The words for a problem on a purchase document. A warning code reads from `purchase:warning.<CODE>` with its money,
 * quantity and date params formatted (T-1411 D6); a blocking reason reads from `errors:reason.<CODE>` with the server's
 * params (`lineNo`, `remaining`). A code with no entry reads as the generic wording, never the raw code, and the
 * server's English message is never shown.
 */
export function purchaseIssueText(issue: PurchaseIssue, names?: PurchaseIssueNames, context?: PurchaseIssueContext): string {
  // T-4216 D4: a debit note with nothing to debit says so in its own words, not the generic document text.
  if (context === 'debit_note' && issue.code === 'PURCHASE_TOTAL_ZERO') return dynamicT('purchase:debitNote.banner.zeroTotal');
  const p: Params = { ...(issue.params ?? {}) };
  if (issue.lineNo !== undefined && p['lineNo'] === undefined) p['lineNo'] = issue.lineNo;
  const aboutLots = lotWarningText(issue.code, p);
  if (aboutLots) return aboutLots;
  const warningKey = `purchase:warning.${issue.code}`;
  if (i18n.exists(warningKey)) {
    switch (issue.code) {
      case 'PURCHASE_SUPPLIER_BILL_DUPLICATE':
        // T-4207 D3: `supplierBillNumber` is the number the supplier printed, `number` is our existing bill's number.
        return dynamicT(warningKey, {
          supplierBillNumber: String(p['supplierBillNumber'] ?? ''),
          number: String(p['number'] ?? '') || dynamicT('purchase:list.draft'),
        });
      case 'PURCHASE_TOTAL_MISMATCH':
        return dynamicT(warningKey, { expected: money(p['expected']), computed: money(p['computed']) });
      case 'PURCHASE_GSTIN_STATE_MISMATCH':
        return dynamicT(warningKey, { gstinState: String(p['gstinState'] ?? ''), stateCode: String(p['stateCode'] ?? '') });
      case 'STOCK_GOES_NEGATIVE':
        return dynamicT(warningKey, {
          item: names?.item?.(String(p['itemId'])) ?? dynamicT('purchase:warning.anItem'),
          godown: names?.godown?.(String(p['godownId'])) ?? dynamicT('purchase:warning.aGodown'),
          quantity: formatQuantity(String(p['quantity'] ?? '0')),
          date: p['date'] ? formatDate(String(p['date'])) : '',
        });
      case 'DATE_IN_FUTURE':
        return dynamicT(warningKey, { date: p['date'] ? formatDate(String(p['date'])) : '', today: p['today'] ? formatDate(String(p['today'])) : '' });
      case 'PURCHASE_CONVERSION_EXCEEDS_REMAINING':
        return dynamicT(warningKey, { ...p, remaining: formatQuantity(String(p['remaining'] ?? '0')) });
      default:
        return dynamicT(warningKey, p);
    }
  }
  const reasonKey = `errors:reason.${issue.code}`;
  if (i18n.exists(reasonKey, p)) return dynamicT(reasonKey, p);
  return dynamicT('purchase:warning.unknown');
}
