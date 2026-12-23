import { useAccountingSettings, useFinancialYears } from '../../entities/accounting-book/index.js';
import { BooksStartForm } from '../../features/set-books-start/index.js';
import { PeriodLockControl } from '../../features/set-period-lock/index.js';
import { useAccountingTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { REPORT_TABLE, REPORT_TH, REPORT_THEAD } from '../../shared/lib/reportTable.js';
import { FadeIn, ReportErrorState, SectionCard, Skeleton, StatusChip } from '../../shared/ui/index.js';

/** `/accounting/settings` (T-0806): books start date, financial years (read only) and the period lock. Changing needs `accounting.approve`. */
export function AccountingSettingsPage() {
  const { t } = useAccountingTranslation();
  const settings = useAccountingSettings();
  const years = useFinancialYears();

  if (settings.error) {
    return <ReportErrorState error={settings.error} onRetry={() => void settings.refetch()} what={t('accounting:settings.what')} />;
  }
  const data = settings.data;

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <p className="text-sm text-text-muted">{t('accounting:settings.description')}</p>
      {!data ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <FadeIn className="flex flex-col gap-4">
          <SectionCard title={t('accounting:settings.booksStart.title')} description={t('accounting:settings.booksStart.description')}>
            <BooksStartForm settings={data} />
          </SectionCard>

          <SectionCard title={t('accounting:settings.years.title')} description={t('accounting:settings.years.description')} bodyClassName="p-0">
            <div className="overflow-x-auto">
              <table className={`${REPORT_TABLE} min-w-[26rem]`}>
                <caption className="sr-only">{t('accounting:settings.years.title')}</caption>
                <thead className={REPORT_THEAD}>
                  <tr>
                    <th scope="col" className={`${REPORT_TH} text-left`}>
                      {t('accounting:settings.years.label')}
                    </th>
                    <th scope="col" className={`${REPORT_TH} text-left`}>
                      {t('accounting:settings.years.start')}
                    </th>
                    <th scope="col" className={`${REPORT_TH} text-left`}>
                      {t('accounting:settings.years.end')}
                    </th>
                    <th scope="col" className={`${REPORT_TH} text-left`}>
                      {t('accounting:settings.years.status')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(years.data ?? []).map((fy) => (
                    <tr key={fy.id} className="border-t border-border hover:bg-surface-muted">
                      <th scope="row" className="px-3 py-2.5 text-left text-sm font-medium text-text">
                        {fy.label}
                        {fy.label === data.currentFinancialYear.label ? (
                          <StatusChip tone="primary" className="ml-2">
                            {t('accounting:settings.years.current')}
                          </StatusChip>
                        ) : null}
                      </th>
                      <td className="px-3 py-2 tabular-nums">{formatDate(fy.startDate)}</td>
                      <td className="px-3 py-2 tabular-nums">{formatDate(fy.endDate)}</td>
                      <td className="px-3 py-2">
                        <StatusChip tone={fy.status === 'open' ? 'success' : 'neutral'}>{t(`accounting:settings.years.state.${fy.status}`)}</StatusChip>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>

          <SectionCard title={t('accounting:settings.lock.title')} description={t('accounting:settings.lock.description')}>
            <PeriodLockControl settings={data} />
          </SectionCard>
        </FadeIn>
      )}
    </div>
  );
}
