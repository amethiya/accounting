import { PROFIT_FIGURE_KEYS } from '@books/shared';
import type { YearEndClosingView, YearEndOverview } from '@books/shared';
import { FileSpreadsheet } from 'lucide-react';
import { Link } from 'react-router-dom';

import { CarryForwardResult, ResultAmount } from '../../../entities/financial-year/index.js';
import { ReopenYearAction } from '../../../features/reopen-financial-year/index.js';
import { useAllPermissions } from '../../../shared/hooks/useAllPermissions.js';
import { useYearEndTranslation } from '../../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { Button, DescriptionList, SectionCard, StatusChip } from '../../../shared/ui/index.js';

const LINK = 'font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** Every close and reopen of one year, newest first (T-2011 D4). Also shown under the wizard of a reopened year. */
export function YearEndHistory({ history }: { history: readonly YearEndClosingView[] }) {
  const { t } = useYearEndTranslation();
  if (history.length === 0) return null;
  return (
    <SectionCard title={t('yearEnd:history.title')}>
      <ol className="flex flex-col gap-4">
        {history.flatMap((c) => [
          ...(c.reopenedAt
            ? [
                <li key={`${c.id}-reopened`} className="border-l-2 border-warning pl-3 text-sm">
                  <p className="font-medium text-text">{t('yearEnd:history.reopened', { name: c.reopenedByName ?? '', date: formatDateTime(c.reopenedAt) })}</p>
                  {c.reopenReason ? <p className="text-text-muted">{t('yearEnd:history.reason', { reason: c.reopenReason })}</p> : null}
                </li>,
              ]
            : []),
          <li key={`${c.id}-closed`} className="border-l-2 border-success pl-3 text-sm">
            <p className="font-medium text-text">{t('yearEnd:history.closed', { name: c.closedByName, date: formatDateTime(c.closedAt) })}</p>
            {c.netProfit !== null ? (
              <p className="text-text-muted">
                <ResultAmount netProfit={c.netProfit} />
              </p>
            ) : null}
            {c.note ? <p className="text-text-muted">{t('yearEnd:history.note', { note: c.note })}</p> : null}
          </li>,
        ])}
      </ol>
    </SectionCard>
  );
}

export interface YearEndSummaryProps {
  overview: YearEndOverview;
  canAct: boolean;
}

/** A closed year: what closing did, what was accepted, the carry-forward proof and the history (T-2011 D4). */
export function YearEndSummary({ overview, canAct }: YearEndSummaryProps) {
  const { t } = useYearEndTranslation();
  const canExport = useAllPermissions(PROFIT_FIGURE_KEYS);
  const { closing, financialYear } = overview;
  if (!closing) return null;
  return (
    <div className="flex flex-col gap-5">
      <SectionCard
        title={t('yearEnd:summary.title', { label: financialYear.label })}
        description={t('yearEnd:summary.closedBy', { date: formatDate(closing.closedAt), name: closing.closedByName })}
        actions={<StatusChip tone="success">{t('yearEnd:state.closed')}</StatusChip>}
      >
        <DescriptionList
          items={[
            { label: t('yearEnd:col.result'), value: closing.netProfit !== null ? <ResultAmount netProfit={closing.netProfit} /> : t('yearEnd:rail.hidden') },
            {
              label: t('yearEnd:summary.journal'),
              value: closing.transferVoucherId ? (
                <Link to={`/accounting/vouchers/${closing.transferVoucherId}`} className={LINK}>
                  {closing.transferVoucherNumber}
                </Link>
              ) : (
                t('yearEnd:summary.noJournal')
              ),
            },
            { label: t('yearEnd:summary.lockedThrough'), value: formatDate(closing.lockAfterClose) },
            ...closing.appropriation.map((line) => ({
              label: t('yearEnd:summary.transferredTo', { ledger: line.ledgerName }),
              value: line.amount !== null ? `${line.sharePercent}% · ${formatMoney(line.amount)}` : `${line.sharePercent}%`,
            })),
          ]}
        />
        <div className="mt-4 flex flex-wrap gap-3">
          {canExport ? (
            <Button asChild>
              <Link to={`/reports/itr-pack?financialYearId=${financialYear.id}`}>
                <FileSpreadsheet aria-hidden="true" className="h-4 w-4" />
                {t('yearEnd:done.export')}
              </Link>
            </Button>
          ) : null}
          {canAct && overview.canReopen ? (
            <ReopenYearAction financialYear={financialYear} transferVoucherNumber={closing.transferVoucherNumber} lockBeforeClose={closing.lockBeforeClose} />
          ) : null}
        </div>
      </SectionCard>
      <CarryForwardResult financialYearId={financialYear.id} />
      {closing.acknowledgedWarnings.length > 0 ? (
        <SectionCard title={t('yearEnd:summary.warnings')} description={t('yearEnd:summary.warningsHint')}>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-text">
            {closing.acknowledgedWarnings.map((w) => (
              <li key={w.code}>
                {t(`yearEnd:check.${w.code}.title`)} <span className="tabular-nums text-text-muted">({w.count})</span>
                {w.amount ? <span className="ml-1.5 tabular-nums">{formatMoney(w.amount)}</span> : null}
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : null}
      <YearEndHistory history={overview.history} />
    </div>
  );
}
