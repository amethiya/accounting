import type { GroupReportFigures, GroupReportView } from '@books/shared';

import { useGroupReportsTranslation } from '../../../shared/i18n/index.js';
import { compareMoney, formatDrCr, formatMoney, absMoney } from '../../../shared/lib/money.js';
import { REPORT_NUM, REPORT_ROW, REPORT_TABLE, REPORT_TH, REPORT_TH_STICKY, REPORT_THEAD, REPORT_WRAP } from '../../../shared/lib/reportTable.js';
import { Alert, EmptyState } from '../../../shared/ui/index.js';

const ROW_HEAD = 'sticky left-0 z-[1] bg-surface px-3 py-2 text-left';

/** M25: a combined statement, one column per company, then adjustments, then the group total. */
export function GroupStatement({ report }: { report: GroupReportView }) {
  const { t } = useGroupReportsTranslation();
  const signed = report.kind === 'trial_balance';
  const show = (value: string): string => {
    const side = compareMoney(value, '0.00');
    if (side === 0) return '—';
    return signed ? formatDrCr(absMoney(value), side > 0 ? 'dr' : 'cr') : formatMoney(value);
  };
  const cells = (f: GroupReportFigures, format = show) => (
    <>
      {f.amounts.map((a, i) => (
        <td key={report.companies[i]?.id ?? i} className={REPORT_NUM}>
          {format(a)}
        </td>
      ))}
      {report.adjustmentCount > 0 ? <td className={REPORT_NUM}>{format(f.adjustment)}</td> : null}
      <td className={`${REPORT_NUM} font-semibold`}>{format(f.total)}</td>
    </>
  );
  const sections = report.sections.filter((s) => s.rows.length > 0);

  return (
    <div className="flex flex-col gap-4">
      {report.balanced ? null : <Alert tone="warning" title={t('groupReports:report.notBalanced')} />}
      {report.warnings.map((w, i) => (
        <Alert
          key={i}
          tone="warning"
          title={`${w.companyName}: ${t(`reports:warnings.${w.code}` as 'reports:warnings.REPORTS_ROWS_TRUNCATED', { defaultValue: w.code, ...(w.params ?? {}) })}`}
        />
      ))}
      {sections.length === 0 ? (
        <EmptyState title={t('groupReports:report.empty')} />
      ) : (
        <div className={REPORT_WRAP}>
          <table className={`${REPORT_TABLE} min-w-[46rem]`}>
            <caption className="sr-only">{t(`groupReports:tab.${report.kind}`)}</caption>
            <thead className={REPORT_THEAD}>
              <tr>
                <th scope="col" className={`${REPORT_TH_STICKY} min-w-52 text-left`}>
                  {t('groupReports:col.account')}
                </th>
                {report.companies.map((c) => (
                  <th key={c.id} scope="col" className={`${REPORT_TH} text-right`}>
                    {c.name}
                  </th>
                ))}
                {report.adjustmentCount > 0 ? (
                  <th scope="col" className={`${REPORT_TH} text-right`}>
                    {t('groupReports:tab.adjustments')}
                  </th>
                ) : null}
                <th scope="col" className={`${REPORT_TH} text-right`}>
                  {t('groupReports:col.group')}
                </th>
              </tr>
            </thead>
            {sections.map((s) => (
              <tbody key={s.key}>
                {signed ? null : (
                  <tr className="border-t border-border bg-surface-muted">
                    <th scope="rowgroup" colSpan={report.companies.length + (report.adjustmentCount > 0 ? 3 : 2)} className="px-3 py-2 text-left font-semibold">
                      {t(`groupReports:section.${s.key}`)}
                    </th>
                  </tr>
                )}
                {s.rows.map((r) => (
                  <tr key={r.key} className={REPORT_ROW}>
                    <th scope="row" className={`${ROW_HEAD} ${r.depth === 0 ? 'font-medium' : 'font-normal'}`}>
                      <span className="block" style={{ paddingInlineStart: `${r.depth}rem` }}>
                        {r.labelKey ? t(`reports:statement.${r.labelKey}` as 'reports:statement.row.closingStock', { defaultValue: r.name }) : r.name}
                      </span>
                    </th>
                    {cells(r)}
                  </tr>
                ))}
                {signed ? null : (
                  <tr className="border-t border-border-strong font-semibold">
                    <th scope="row" className={ROW_HEAD}>
                      {t('groupReports:col.total')}
                    </th>
                    {cells(s.total)}
                  </tr>
                )}
              </tbody>
            ))}
            <tbody>
              {report.results.map((r) => (
                <tr key={r.key} className="border-t border-border-strong bg-surface-muted font-semibold">
                  <th scope="row" className="sticky left-0 z-[1] bg-surface-muted px-3 py-2 text-left">
                    {t(`groupReports:result.${r.key}`)}
                  </th>
                  {cells(r, formatMoney)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
