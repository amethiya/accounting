import type { ExpenseIssue } from '@books/shared';

import { i18n } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';

type Params = Record<string, string | number>;
type DynamicT = (key: string, options?: object) => string;
const dynamicT = i18n.t.bind(i18n) as unknown as DynamicT;

/**
 * The words for a problem on an expense. A warning code reads from `errors:warning.<CODE>` with its date params formatted
 * (T-1511 D6); a blocking reason reads from `errors:reason.<CODE>` with the server's params (`lineNo`). A code with no
 * entry reads as the generic wording, never the raw code, and the server's English message is never shown.
 */
export function expenseIssueText(issue: ExpenseIssue): string {
  const p: Params = { ...(issue.params ?? {}) };
  if (issue.lineNo !== undefined && p['lineNo'] === undefined) p['lineNo'] = issue.lineNo;
  const warningKey = `errors:warning.${issue.code}`;
  if (i18n.exists(warningKey)) {
    if (issue.code === 'DATE_IN_FUTURE') {
      return dynamicT(warningKey, {
        date: p['date'] ? formatDate(String(p['date'])) : '',
        today: p['today'] ? formatDate(String(p['today'])) : '',
      });
    }
    if (issue.code === 'EXPENSE_VENDOR_BILL_DUPLICATE') {
      return dynamicT(warningKey, {
        number: String(p['number'] ?? '') || dynamicT('expenses:list.draft'),
      });
    }
    return dynamicT(warningKey, p);
  }
  const reasonKey = `errors:reason.${issue.code}`;
  if (i18n.exists(reasonKey, p)) return dynamicT(reasonKey, p);
  return dynamicT('expenses:issues.unknown');
}
