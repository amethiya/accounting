import type { GroupReportFigures, GroupReportView } from '@books/shared';

import { useGroupReportsTranslation } from '../../../shared/i18n/index.js';
import { compareMoney, formatDrCr, formatMoney, absMoney } from '../../../shared/lib/money.js';
import { Alert, EmptyState, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '../../../shared/ui/index.js';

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
        <TableCell key={report.companies[i]?.id ?? i} kind="money">
          {format(a)}
        </TableCell>
      ))}
      {report.adjustmentCount > 0 ? <TableCell kind="money">{format(f.adjustment)}</TableCell> : null}
      <TableCell kind="money" className="font-semibold">{format(f.total)}</TableCell>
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
        <Table maxHeight="none" className="min-w-[46rem]">
          <caption className="sr-only">{t(`groupReports:tab.${report.kind}`)}</caption>
          <TableHeader>
            <tr>
              <TableColumn sticky="first" className="min-w-52">
                {t('groupReports:col.account')}
              </TableColumn>
              {report.companies.map((c) => (
                <TableColumn key={c.id} align="right">
                  {c.name}
                </TableColumn>
              ))}
              {report.adjustmentCount > 0 ? (
                <TableColumn align="right">
                  {t('groupReports:tab.adjustments')}
                </TableColumn>
              ) : null}
              <TableColumn align="right">
                {t('groupReports:col.group')}
              </TableColumn>
            </tr>
          </TableHeader>
          {sections.map((s) => (
            <TableBody key={s.key}>
              {signed ? null : (
                <tr className="bg-surface-muted">
                  <TableCell
                    rowHeader
                    scope="rowgroup"
                    colSpan={report.companies.length + (report.adjustmentCount > 0 ? 3 : 2)}
                    className="font-semibold"
                  >
                    {t(`groupReports:section.${s.key}`)}
                  </TableCell>
                </tr>
              )}
              {s.rows.map((r) => (
                <TableRow key={r.key}>
                  <TableCell sticky="first" rowHeader className={r.depth === 0 ? 'font-medium' : undefined}>
                    <span className="block" style={{ paddingInlineStart: `${r.depth}rem` }}>
                      {r.labelKey ? t(`reports:statement.${r.labelKey}` as 'reports:statement.row.closingStock', { defaultValue: r.name }) : r.name}
                    </span>
                  </TableCell>
                  {cells(r)}
                </TableRow>
              ))}
              {signed ? null : (
                <TableRow className="font-semibold">
                  <TableCell sticky="first" rowHeader className="font-semibold">
                    {t('groupReports:col.total')}
                  </TableCell>
                  {cells(s.total)}
                </TableRow>
              )}
            </TableBody>
          ))}
          <TableBody>
            {report.results.map((r) => (
              <tr key={r.key} className="bg-surface-muted font-semibold">
                <TableCell sticky="first" rowHeader>
                  {t(`groupReports:result.${r.key}`)}
                </TableCell>
                {cells(r, formatMoney)}
              </tr>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
