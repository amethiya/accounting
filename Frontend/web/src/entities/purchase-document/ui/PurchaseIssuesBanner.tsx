import type { PurchaseIssue } from '@books/shared';
import { Link } from 'react-router-dom';

import { usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { Alert } from '../../../shared/ui/index.js';
import { purchaseIssueText } from '../model/issueText.js';
import type { PurchaseIssueContext, PurchaseIssueNames } from '../model/issueText.js';
import { billPath } from '../model/paths.js';

export interface PurchaseIssuesBannerProps {
  blocking?: readonly PurchaseIssue[] | undefined;
  warnings?: readonly PurchaseIssue[] | undefined;
  names?: PurchaseIssueNames | undefined;
  context?: PurchaseIssueContext | undefined;
}

const LINK_CLASS = 'font-medium underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** One issue's words, plus a link to the other bill when the warning names one (a duplicate supplier bill number). */
function IssueLine({ issue, names, context }: { issue: PurchaseIssue; names: PurchaseIssueNames | undefined; context: PurchaseIssueContext | undefined }) {
  const { t } = usePurchaseTranslation();
  const otherId = issue.code === 'PURCHASE_SUPPLIER_BILL_DUPLICATE' ? issue.params?.['documentId'] : undefined;
  return (
    <span>
      {purchaseIssueText(issue, names, context)}
      {typeof otherId === 'string' ? (
        <>
          {' '}
          <Link to={billPath(otherId)} className={LINK_CLASS}>
            {t('purchase:issues.openOtherBill')}
          </Link>
        </>
      ) : null}
    </span>
  );
}

/** The server's problems on a document: blocking ones in the danger tone, warnings in the warning tone. Renders nothing when there are none. */
export function PurchaseIssuesBanner({ blocking = [], warnings = [], names, context }: PurchaseIssuesBannerProps) {
  const { t } = usePurchaseTranslation();
  return (
    <>
      {blocking.length > 0 ? (
        <Alert
          tone="danger"
          title={t('purchase:issues.blocking', { count: blocking.length })}
          description={
            <span className="flex flex-col gap-0.5">
              {blocking.map((issue, i) => (
                <IssueLine key={`${issue.code}-${i}`} issue={issue} names={names} context={context} />
              ))}
            </span>
          }
        />
      ) : null}
      {warnings.length > 0 ? (
        <Alert
          tone="warning"
          title={t('purchase:issues.warnings', { count: warnings.length })}
          description={
            <span className="flex flex-col gap-0.5">
              {warnings.map((issue, i) => (
                <IssueLine key={`${issue.code}-${i}`} issue={issue} names={names} context={context} />
              ))}
            </span>
          }
        />
      ) : null}
    </>
  );
}
