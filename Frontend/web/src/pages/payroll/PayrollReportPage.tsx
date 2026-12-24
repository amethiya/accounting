import type { PayrollReport } from '@books/shared';
import { useState } from 'react';

import { getPayrollReport } from '../../shared/api/payroll.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePayrollTranslation } from '../../shared/i18n/index.js';
import { todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { ApiErrorState, FormField, Input, PlainTable, SectionCard, col } from '../../shared/ui/index.js';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
/** April of the running financial year. */
const yearStart = (month: string) => `${Number(month.slice(0, 4)) - (month.slice(5) < '04' ? 1 : 0)}-04`;

/** `/payroll/report`: what each person earned over a span of months. */
export function PayrollReportPage() {
  const { t } = usePayrollTranslation();
  const now = todayIso().slice(0, 7);
  const [range, setRange] = useState({ from: yearStart(now), to: now });
  const valid = MONTH.test(range.from) && MONTH.test(range.to) && range.from <= range.to;
  const query = useModuleQuery(['payroll', 'report', range], (signal) => getPayrollReport(range, signal), valid);
  const amounts: [keyof PayrollReport['total'], string][] = [
    ['gross', t('payroll:report.gross')],
    ['pf', t('payroll:slip.pf')],
    ['esi', t('payroll:slip.esi')],
    ['professionalTax', t('payroll:slip.professionalTax')],
    ['incomeTax', t('payroll:slip.incomeTax')],
    ['net', t('payroll:report.net')],
    ['employerShare', t('payroll:report.employerShare')],
  ];
  const total = query.data?.total;
  return (
    <SectionCard title={t('payroll:tab.report')} description={t('payroll:report.note')}>
      <div className="mb-4 flex flex-wrap gap-3">
        <FormField label={t('payroll:report.from')}>
          <Input type="month" value={range.from} onChange={(e) => setRange((p) => ({ ...p, from: e.target.value }))} />
        </FormField>
        <FormField label={t('payroll:report.to')}>
          <Input type="month" value={range.to} onChange={(e) => setRange((p) => ({ ...p, to: e.target.value }))} />
        </FormField>
      </div>
      {query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('payroll:tab.report')} />
      ) : (
        <PlainTable<PayrollReport['rows'][number]>
          tableId="payroll.report"
          rows={query.data?.rows ?? []}
          loading={query.isLoading}
          getRowId={(r) => r.employee.id}
          emptyTitle={t('payroll:report.empty')}
          columns={[
            col('name', t('payroll:field.name'), (r) => <span className="font-medium">{r.employee.name}</span>, { mobile: 'title' }),
            col('months', t('payroll:report.months'), (r) => String(r.months), { kind: 'number' }),
            ...amounts.map(([key, label]) => col<PayrollReport['rows'][number]>(key, label, (r) => formatMoney(r[key]), { kind: 'money' })),
          ]}
          totals={total ? { label: t('payroll:report.total'), cells: Object.fromEntries(amounts.map(([key]) => [key, formatMoney(total[key])])) } : undefined}
        />
      )}
    </SectionCard>
  );
}
