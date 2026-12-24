import { FileText } from 'lucide-react';
import { Link } from 'react-router-dom';

import { GstReturnActions } from './GstReturnActions.js';
import { GstReturnStatusChip, useGstReturnPeriod } from '../../../entities/gst/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { ApiErrorState } from '../../../shared/ui/index.js';
import { Skeleton } from '../../../shared/ui/index.js';

export interface GstReturnStatusBarProps {
  returnType: 'gstr1' | 'gstr3b';
  period: string;
}

const LINK = 'inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * The return status bar on the GSTR-1 and GSTR-3B pages (T-1914 D4): status chip, due date (overdue in danger), when it was filed and
 * the ARN, links to the set-off and payment drafts (GSTR-3B), and the transitions the user may make. Recording only: filing happens on the portal.
 */
export function GstReturnStatusBar({ returnType, period }: GstReturnStatusBarProps) {
  const { t } = useGstTranslation();
  const canSeeVouchers = usePermission('accounting.view');
  const query = useGstReturnPeriod(returnType, period);

  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('gst:returnStatus.what')} />;
  if (!query.data) return <Skeleton className="h-14 w-full" />;
  const view = query.data;
  const overdue = view.due.overdue && view.status !== 'filed';

  return (
    <section aria-label={t('gst:returnStatus.label')} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <GstReturnStatusChip status={view.status} size="md" />
        <span className={overdue ? 'font-medium text-danger' : 'text-text-muted'}>
          {overdue ? t('gst:returnStatus.overdue', { date: formatDate(view.due.date) }) : t('gst:returnStatus.due', { date: formatDate(view.due.date) })}
        </span>
        {view.status === 'filed' && view.filedOn ? (
          <span className="text-text">
            {t('gst:returnStatus.filedOn', { date: formatDate(view.filedOn) })}
            {view.arn ? (
              <>
                {' · '}
                {t('gst:returnStatus.arn')} <span className="font-mono tabular-nums">{view.arn}</span>
              </>
            ) : null}
          </span>
        ) : null}
        {view.status === 'prepared' && view.preparedAt && view.preparedBy ? (
          <span className="text-text-muted">{t('gst:returnStatus.preparedBy', { name: view.preparedBy.name, date: formatDate(view.preparedAt) })}</span>
        ) : null}
        {returnType === 'gstr3b' && canSeeVouchers && view.setoffVoucherId ? (
          <Link to={`/accounting/vouchers/${view.setoffVoucherId}`} className={LINK}>
            <FileText aria-hidden="true" className="size-4" />
            {t('gst:returnStatus.setoffLink')}
          </Link>
        ) : null}
        {returnType === 'gstr3b' && canSeeVouchers && view.paymentVoucherId ? (
          <Link to={`/accounting/vouchers/${view.paymentVoucherId}`} className={LINK}>
            <FileText aria-hidden="true" className="size-4" />
            {t('gst:returnStatus.paymentLink')}
          </Link>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <GstReturnActions returnType={returnType} period={period} />
      </div>
    </section>
  );
}
