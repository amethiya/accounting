import { Receipt } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useBusinessGst } from '../../../entities/dashboard/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { useEntitlements } from '../../../shared/lib/entitlements.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { Button, Card, Skeleton, StatusChip } from '../../../shared/ui/index.js';
import type { StatusChipTone } from '../../../shared/ui/index.js';

const STATUS_TONE: Record<'open' | 'prepared' | 'filed', StatusChipTone> = {
  open: 'neutral',
  prepared: 'info',
  filed: 'success',
};

/**
 * GST snapshot (T-2712 D4): this return period's output tax, input credit and the cash payable, with the GSTR-1 and GSTR-3B
 * status. Read-only. Requested only with `gst.view`; a business that is not GST-registered gets no card and no nag.
 */
export function GstSnapshotCard() {
  const { t } = useAppTranslation('dashboard');
  const entitled = useEntitlements();
  const canView = usePermission('gst.view') && entitled('feature.gst_working');
  const query = useBusinessGst(canView);

  if (!canView) return null;
  if (query.isLoading) {
    return (
      <Card className="flex flex-col gap-3 p-4" aria-busy="true">
        <h3 className="text-base font-semibold text-text">{t('business.gst.title')}</h3>
        <Skeleton className="h-16 w-full" />
      </Card>
    );
  }
  if (query.isError) {
    return (
      <Card className="flex flex-col items-start gap-3 p-5">
        <h3 className="text-base font-semibold text-text">{t('business.gst.title')}</h3>
        <p className="text-sm text-text-muted">{t('business.loadFailed', { label: t('business.gst.title') })}</p>
        <Button type="button" size="sm" variant="secondary" onClick={() => void query.refetch()}>
          {t('business.retry')}
        </Button>
      </Card>
    );
  }
  const data = query.data;
  if (!data || !data.registered) return null;
  const { returns } = data;

  return (
    <Card className="flex flex-col gap-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary-subtle text-primary">
            <Receipt className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-text">{t('business.gst.title')}</h3>
            <p className="text-sm text-text-muted">{t('business.gst.description', { period: data.periodLabel })}</p>
          </div>
        </div>
        <Link
          to={`/gst/gstr3b?period=${encodeURIComponent(data.period)}`}
          className="text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('business.gst.open')}
        </Link>
      </div>

      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-text-muted">{t('business.gst.output')}</dt>
          <dd className="text-lg font-semibold tabular-nums text-text">{formatMoney(data.outputTax.total)}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-text-muted">{t('business.gst.itc')}</dt>
          <dd className="text-lg font-semibold tabular-nums text-text">{formatMoney(data.itcAvailable.total)}</dd>
        </div>
        <div className="flex flex-col gap-1 rounded-md bg-surface-muted p-3">
          <dt className="text-sm font-medium text-text">{t('business.gst.cashPayable')}</dt>
          <dd className="text-2xl font-semibold tabular-nums text-text">{formatMoney(data.cashPayable)}</dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-3 text-sm">
        <span className="flex items-center gap-2 text-text-muted">
          {t('business.gst.gstr1')}
          <StatusChip tone={STATUS_TONE[returns.gstr1]}>{t(`business.gst.status.${returns.gstr1}`)}</StatusChip>
        </span>
        <span className="flex items-center gap-2 text-text-muted">
          {t('business.gst.gstr3b')}
          <StatusChip tone={STATUS_TONE[returns.gstr3b]}>{t(`business.gst.status.${returns.gstr3b}`)}</StatusChip>
        </span>
        <span className="flex items-center gap-2 text-text-muted">
          {t('business.gst.due')} {formatDate(returns.dueDate3b)}
          {returns.overdue3b && returns.gstr3b !== 'filed' ? <StatusChip tone="danger">{t('business.gst.overdue')}</StatusChip> : null}
        </span>
      </div>
    </Card>
  );
}
