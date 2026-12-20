import { i18n } from '../../../shared/i18n/index.js';
import { formatIssueParams, type IssueParams } from '../../../shared/lib/issueParams.js';

type Params = IssueParams;
const dynamicT = i18n.t.bind(i18n) as unknown as (key: string, options?: object) => string;

/**
 * The words for a review problem the server reports as a code: a blocking reason or a bulk-approve
 * result (`errors:reason.<CODE>`), or a non-blocking warning (`accounting:warning.<CODE>`,
 * `review:warning.<CODE>`). A code with no entry reads as the generic wording, never the raw code
 * (T-0501 D6), and the server's English message is never shown.
 */
export function reviewIssueText(code: string, params?: Params, kind: 'blocking' | 'warning' = 'blocking'): string {
  // T-4217 D1: money, date and quantity params are formatted once here, for every review issue and document type.
  const p = formatIssueParams(params);
  // A warning reads from its warning wording first: the same code can also be a blocking reason with different words.
  const keys =
    kind === 'warning'
      ? [`review:warning.${code}`, `accounting:warning.${code}`, `errors:reason.${code}`]
      : [`errors:reason.${code}`, `review:warning.${code}`, `accounting:warning.${code}`];
  for (const key of keys) {
    if (!i18n.exists(key, p ?? {})) continue;
    const text = dynamicT(key, p ?? {});
    // A sentence whose numbers were not sent (the queue list carries codes only) never shows a raw placeholder.
    if (!text.includes('{{')) return text;
    return shortWarning(code) ?? i18n.t('review:issue.unknown');
  }
  return i18n.t('review:issue.unknown');
}

/** The parameter-free headline of a warning (`review:warningShort.<CODE>`), if it has one. */
function shortWarning(code: string): string | null {
  const key = `review:warningShort.${code}`;
  return i18n.exists(key) ? dynamicT(key) : null;
}

/** A warning where only its code is known (the review queue rows): its headline, else the full wording when it needs no parameters. */
export function reviewWarningHeadline(code: string): string {
  return shortWarning(code) ?? reviewIssueText(code, undefined, 'warning');
}
