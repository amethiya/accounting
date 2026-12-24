import type { ExpenseIssue } from '@books/shared';
import { Link } from 'react-router-dom';

import { useExpensesTranslation } from '../../../shared/i18n/index.js';
import { Alert } from '../../../shared/ui/index.js';
import { expenseIssueText } from '../model/issueText.js';
import { expensePath } from '../model/paths.js';

export interface ExpenseIssuesBannerProps {
  blocking?: readonly ExpenseIssue[] | undefined;
  warnings?: readonly ExpenseIssue[] | undefined;
}

const LINK_CLASS = 'font-medium underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** One issue's words, plus a link to the other expense when the warning names one (a duplicate vendor bill number). */
function IssueLine({ issue }: { issue: ExpenseIssue }) {
  const { t } = useExpensesTranslation();
  const otherId = issue.code === 'EXPENSE_VENDOR_BILL_DUPLICATE' ? issue.params?.['expenseId'] : undefined;
  return (
    <span>
      {expenseIssueText(issue)}
      {typeof otherId === 'string' ? (
        <>
          {' '}
          <Link to={expensePath(otherId)} className={LINK_CLASS}>
            {t('expenses:issues.openOther')}
          </Link>
        </>
      ) : null}
    </span>
  );
}

/** The server's problems on an expense: blocking ones in the danger tone, warnings in the warning tone. Renders nothing when there are none. */
export function ExpenseIssuesBanner({ blocking = [], warnings = [] }: ExpenseIssuesBannerProps) {
  const { t } = useExpensesTranslation();
  return (
    <>
      {blocking.length > 0 ? (
        <Alert
          tone="danger"
          title={t('expenses:issues.blocking', { count: blocking.length })}
          description={
            <span className="flex flex-col gap-0.5">
              {blocking.map((issue, i) => (
                <IssueLine key={`${issue.code}-${i}`} issue={issue} />
              ))}
            </span>
          }
        />
      ) : null}
      {warnings.length > 0 ? (
        <Alert
          tone="warning"
          title={t('expenses:issues.warnings', { count: warnings.length })}
          description={
            <span className="flex flex-col gap-0.5">
              {warnings.map((issue, i) => (
                <IssueLine key={`${issue.code}-${i}`} issue={issue} />
              ))}
            </span>
          }
        />
      ) : null}
    </>
  );
}
