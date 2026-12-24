import type { BankingIssue } from "@books/shared";

import { useBankingTranslation } from "../../../shared/i18n/index.js";
import { Alert } from "../../../shared/ui/index.js";
import { bankingIssueText } from "../model/issueText.js";

export interface BankingIssuesBannerProps {
  blocking?: readonly BankingIssue[] | undefined;
  warnings?: readonly BankingIssue[] | undefined;
}

/** The server's problems on a banking document: blocking ones in the danger tone, warnings in the warning tone. Renders nothing when there are none. */
export function BankingIssuesBanner({
  blocking = [],
  warnings = [],
}: BankingIssuesBannerProps) {
  const { t } = useBankingTranslation();
  return (
    <>
      {blocking.length > 0 ? (
        <Alert
          tone="danger"
          title={t("banking:issues.blocking", { count: blocking.length })}
          description={
            <span className="flex flex-col gap-0.5">
              {blocking.map((issue, i) => (
                <span key={`${issue.code}-${i}`}>
                  {bankingIssueText(issue)}
                </span>
              ))}
            </span>
          }
        />
      ) : null}
      {warnings.length > 0 ? (
        <Alert
          tone="warning"
          title={t("banking:issues.warnings", { count: warnings.length })}
          description={
            <span className="flex flex-col gap-0.5">
              {warnings.map((issue, i) => (
                <span key={`${issue.code}-${i}`}>
                  {bankingIssueText(issue)}
                </span>
              ))}
            </span>
          }
        />
      ) : null}
    </>
  );
}
