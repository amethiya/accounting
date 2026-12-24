import { isIsoDate, formatDate } from './dates.js';
import { formatMoney, formatQuantity } from './money.js';

export type IssueParams = Record<string, string | number>;

/** Parameters a review issue carries as decimal-string money (the server never sends them formatted). */
const MONEY_PARAMS = new Set(['amount', 'limit', 'outstanding', 'balance', 'total', 'difference', 'expected', 'computed']);
/** Parameters that carry a calendar date (ISO `YYYY-MM-DD`). */
const DATE_PARAMS = new Set(['date', 'today', 'validUntil', 'dueDate', 'billDate']);

/** Parameters that carry a stock quantity (NUMERIC(18,4) string). */
const QUANTITY_PARAMS = new Set(['remaining']);

const DECIMAL = /^-?\d+(\.\d+)?$/;

/**
 * Prepares a review issue's parameters for interpolation into its wording: money params in the Indian
 * money format, date params through `formatDate`; everything else (counts, line numbers, codes, names)
 * is left as sent. Money stays a string throughout, never a JS number (HANDOFF §9).
 */
export function formatIssueParams(params: IssueParams | undefined): IssueParams | undefined {
  if (!params) return params;
  const out: IssueParams = { ...params };
  for (const [key, value] of Object.entries(params)) {
    if (typeof value !== 'string') continue;
    if (MONEY_PARAMS.has(key) && DECIMAL.test(value.trim())) out[key] = formatMoney(value);
    else if (QUANTITY_PARAMS.has(key) && DECIMAL.test(value.trim())) out[key] = formatQuantity(value);
    else if (DATE_PARAMS.has(key) && isIsoDate(value)) out[key] = formatDate(value);
  }
  return out;
}
