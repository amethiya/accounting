import type { SalesIssue } from '@books/shared';

import { useSalesTranslation } from '../../../shared/i18n/index.js';
import { Alert } from '../../../shared/ui/index.js';
import { salesIssueText } from '../model/issueText.js';
import type { IssueNames } from '../model/issueText.js';

export interface SalesIssuesBannerProps {
  blocking?: readonly SalesIssue[] | undefined;
  warnings?: readonly SalesIssue[] | undefined;
  names?: IssueNames | undefined;
  /** Words the blocking title for a credit note (T-1313); an invoice by default. */
  docKind?: 'credit_note' | undefined;
}

/** The server's problems on a document: blocking ones in the danger tone, warnings in the warning tone. Renders nothing when there are none. */
export function SalesIssuesBanner({ blocking = [], warnings = [], names, docKind }: SalesIssuesBannerProps) {
  const { t } = useSalesTranslation();
  return (
    <>
      {blocking.length > 0 ? (
        <Alert
          tone="danger"
          title={docKind === 'credit_note' ? t('sales:creditNote.blockingTitle') : t('sales:issues.blocking', { count: blocking.length })}
          description={
            <span className="flex flex-col gap-0.5">
              {blocking.map((issue, i) => (
                <span key={`${issue.code}-${i}`}>{salesIssueText(issue, names)}</span>
              ))}
            </span>
          }
        />
      ) : null}
      {warnings.length > 0 ? (
        <Alert
          tone="warning"
          title={t('sales:issues.warnings', { count: warnings.length })}
          description={
            <span className="flex flex-col gap-0.5">
              {warnings.map((issue, i) => (
                <span key={`${issue.code}-${i}`}>{salesIssueText(issue, names)}</span>
              ))}
            </span>
          }
        />
      ) : null}
    </>
  );
}
