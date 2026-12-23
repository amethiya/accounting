import { CHART_ROW_OTHERS, CHART_ROW_OVERDUE, CHART_ROW_UNASSIGNED } from '@books/shared';
import type { DashboardChart } from '@books/shared';

import { enumLabel, stateName } from '../../shared/i18n/enums.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { parseIsoDate } from '../../shared/lib/dates.js';

type Row = DashboardChart['rows'][number];
const OWN_WORDS = [CHART_ROW_OTHERS, CHART_ROW_OVERDUE, CHART_ROW_UNASSIGNED] as const;

/** The words of a chart in the reader's language: its rows (months, weeks, names, codes), its series and its axis. */
export function useChartWords(chart: DashboardChart) {
  const { t, i18n } = useAppTranslation(['dashboard', 'enums']);

  function codeName(code: string): string {
    if (chart.key === 'salesByState') return stateName(t, code);
    if (chart.key === 'paymentModes') return enumLabel(t, 'bankingInstrument', code as never);
    return t(`dashboard:charts.rows.${code as 'gstr1' | 'gstr3b'}`);
  }

  function rowName(row: Row): string {
    const own = OWN_WORDS.find((word) => word === row.id);
    if (own) return t(`dashboard:charts.rows.${own}`);
    switch (chart.axis) {
      case 'month':
        return new Intl.DateTimeFormat(i18n.language, { month: 'short', year: '2-digit' }).format(parseIsoDate(`${row.id}-01`));
      case 'week':
        return new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' }).format(parseIsoDate(row.id));
      case 'code':
        return codeName(row.id);
      case 'name':
        return row.name ?? row.id;
    }
  }

  return {
    rowName,
    seriesName: (key: string) => t(`dashboard:charts.series.${key as 'current'}`),
    axisName: t(`dashboard:charts.axis.${chart.axis}`),
  };
}
