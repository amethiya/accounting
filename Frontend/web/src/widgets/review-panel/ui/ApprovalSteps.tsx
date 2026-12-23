import type { ReviewApprovalView } from '@books/shared';
import { CheckCircle2, Circle, CircleDot } from 'lucide-react';

import { useReviewTranslation } from '../../../shared/i18n/index.js';
import { formatDateTime } from '../../../shared/lib/dates.js';

/** M20: the approvals this document needs, in order: given, next, still waiting. */
export function ApprovalSteps({ approval, waiting }: { approval: ReviewApprovalView; waiting: boolean }) {
  const { t } = useReviewTranslation();
  return (
    <div className="flex flex-col gap-2 rounded-md border border-border bg-surface-muted p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium text-text">
          {t('review:panel.approval.title', { done: approval.done, total: approval.total })}
        </h3>
        <p className="text-xs text-text-muted">{t('review:panel.approval.rule', { name: approval.ruleName })}</p>
      </div>
      <ol className="flex flex-col gap-1.5">
        {approval.steps.map((step) => {
          const given = step.approvedAt !== null;
          const next = !given && waiting && step.level === approval.done + 1;
          const Icon = given ? CheckCircle2 : next ? CircleDot : Circle;
          return (
            <li key={step.level} className="flex items-start gap-2 text-sm">
              <Icon aria-hidden="true" className={`mt-0.5 h-4 w-4 shrink-0 ${given ? 'text-success' : next ? 'text-primary' : 'text-text-subtle'}`} />
              <span className="flex min-w-0 flex-1 flex-wrap justify-between gap-x-3">
                <span className="text-text">{step.roleName}</span>
                <span className="text-xs tabular-nums text-text-muted">
                  {step.approvedAt
                    ? t('review:panel.approval.given', { when: formatDateTime(step.approvedAt) })
                    : next
                      ? t('review:panel.approval.next')
                      : t('review:panel.approval.waiting')}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
