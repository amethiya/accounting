import type { QueueSummaryView } from '@books/shared';
import { CheckCheck, Clock, Inbox, Undo2 } from 'lucide-react';

import { FirmSlaEditor } from '../../../features/edit-firm-review-sla/index.js';
import { useReviewTranslation } from '../../../shared/i18n/index.js';
import { formatDateTime } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { StatCard } from '../../../shared/ui/index.js';
import type { StatCardTrend } from '../../../shared/ui/index.js';

export interface ReviewQueueSummaryProps {
  summary: QueueSummaryView | undefined;
  loading: boolean;
}

/**
 * The inbox header strip (T-1102 D4, restyled T-4015): four KPI cards from the summary endpoint
 * (waiting with its total, over the firm's SLA, returned, clean and ready for bulk approval), and
 * the SLA itself with its inline editor for whoever may change it. Totals are the server's decimal strings.
 */
export function ReviewQueueSummary({ summary, loading }: ReviewQueueSummaryProps) {
  const { t } = useReviewTranslation();
  const dash = '—';
  const busy = loading && !summary;
  const overdueTrend: StatCardTrend | null =
    summary && summary.submitted.overSla > 0 ? { direction: 'up', tone: 'danger', label: t('review:inbox.summary.overSlaTrend') } : null;
  return (
    <section aria-label={t('review:inbox.summary.label')} className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard tone="info"
          icon={Inbox}
          label={t('review:inbox.summary.waiting')}
          loading={busy}
          value={summary ? summary.submitted.count : dash}
          description={
            summary
              ? summary.submitted.oldestSubmittedAt
                ? `${t('review:inbox.summary.waitingTotal', { amount: formatMoney(summary.submitted.totalAmount) })} · ${t('review:inbox.summary.oldest')} ${formatDateTime(summary.submitted.oldestSubmittedAt)}`
                : t('review:inbox.summary.waitingTotal', { amount: formatMoney(summary.submitted.totalAmount) })
              : ''
          }
        />
        <StatCard tone="danger"
          icon={Clock}
          label={t('review:inbox.summary.overSla')}
          loading={busy}
          value={summary ? summary.submitted.overSla : dash}
          description={summary ? t('review:inbox.summary.overSlaHint', { hours: summary.slaHours }) : ''}
          {...(overdueTrend ? { trend: overdueTrend } : {})}
        />
        <StatCard tone="warning"
          icon={Undo2}
          label={t('review:inbox.summary.returned')}
          loading={busy}
          value={summary ? summary.returned.count : dash}
          description={t('review:inbox.summary.returnedHint')}
        />
        <StatCard tone="success"
          icon={CheckCheck}
          label={t('review:inbox.summary.clean')}
          loading={busy}
          value={summary ? summary.submitted.clean : dash}
          description={t('review:inbox.summary.cleanHint')}
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 text-sm">
        <FirmSlaEditor />
      </div>
    </section>
  );
}
