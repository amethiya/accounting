import type { BankingIssue } from "@books/shared";

import { i18n } from "../../../shared/i18n/index.js";
import { formatDate } from "../../../shared/lib/dates.js";
import { formatMoney } from "../../../shared/lib/money.js";

type Params = Record<string, string | number>;
type DynamicT = (key: string, options?: object) => string;
const dynamicT = i18n.t.bind(i18n) as unknown as DynamicT;

const MONEY_PARAMS = [
  "amount",
  "balance",
  "allocated",
  "bookTotal",
  "statementTotal",
] as const;

const isMoney = (v: string | number | undefined): v is string =>
  typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v);

/**
 * The words for a problem on a banking document. A warning code reads from `errors:warning.<CODE>`; a blocking reason from
 * `errors:reason.<CODE>`, with the server's params (money formatted, dates in the app format). A code with no entry reads as
 * the generic wording, never the raw code, and the server's English message is never shown (T-1611 D6).
 */
export function bankingIssueText(issue: BankingIssue): string {
  const p: Params = { ...(issue.params ?? {}) };
  if (issue.lineNo !== undefined && p["lineNo"] === undefined)
    p["lineNo"] = issue.lineNo;
  for (const k of MONEY_PARAMS)
    if (isMoney(p[k])) p[k] = formatMoney(p[k] as string);
  for (const k of ["date", "today", "chequeDate"] as const)
    if (typeof p[k] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p[k] as string))
      p[k] = formatDate(p[k] as string);
  // The shared wording of DATE_IN_FUTURE names an expense; a banking document gets its own words.
  if (issue.code === "DATE_IN_FUTURE")
    return dynamicT("banking:issues.dateInFuture", p);
  const warningKey = `errors:warning.${issue.code}`;
  if (i18n.exists(warningKey)) return dynamicT(warningKey, p);
  const reasonKey = `errors:reason.${issue.code}`;
  if (i18n.exists(reasonKey)) return dynamicT(reasonKey, p);
  return dynamicT("banking:issues.unknown");
}
