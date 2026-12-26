import { useAccountingSettings, useFinancialYears } from '../../entities/accounting-book/index.js';
import { AuditLockControl } from '../../features/audit-lock/index.js';
import { BooksStartForm } from '../../features/set-books-start/index.js';
import { PeriodLockControl } from '../../features/set-period-lock/index.js';
import { useAccountingTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import {
  FadeIn,
  ReportErrorState,
  ScrollTarget,
  SectionCard,
  Skeleton,
  StatusChip,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from '../../shared/ui/index.js';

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
            <Table bare maxHeight="none" className="min-w-[26rem]">
              <caption className="sr-only">{t('accounting:settings.years.title')}</caption>
              <TableHeader>
                <tr>
                  <TableColumn>
                    {t('accounting:settings.years.label')}
                  </TableColumn>
                  <TableColumn>
                    {t('accounting:settings.years.start')}
                  </TableColumn>
                  <TableColumn>
                    {t('accounting:settings.years.end')}
                  </TableColumn>
                  <TableColumn>
                    {t('accounting:settings.years.status')}
                  </TableColumn>
                </tr>
              </TableHeader>
              <TableBody>
                {(years.data ?? []).map((fy) => (
                  <TableRow key={fy.id}>
                    <TableCell rowHeader className="font-medium">
                      {fy.label}
                      {fy.label === data.currentFinancialYear.label ? (
                        <StatusChip tone="primary" className="ml-2">
                          {t('accounting:settings.years.current')}
                        </StatusChip>
                      ) : null}
                    </TableCell>
                    <TableCell kind="date">{formatDate(fy.startDate)}</TableCell>
                    <TableCell kind="date">{formatDate(fy.endDate)}</TableCell>
                    <TableCell>
                      <StatusChip tone={fy.status === 'open' ? 'success' : 'neutral'}>{t(`accounting:settings.years.state.${fy.status}`)}</StatusChip>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </SectionCard>

          <SectionCard title={t('accounting:settings.lock.title')} description={t('accounting:settings.lock.description')}>
            <PeriodLockControl settings={data} />
          </SectionCard>

          <ScrollTarget name="audit-lock">
            <SectionCard title={t('accounting:auditLock.title')} description={t('accounting:auditLock.description')}>
              <AuditLockControl />
            </SectionCard>
          </ScrollTarget>
        </FadeIn>
      )}
    </div>
  );
}
