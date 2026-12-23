import type { LoanInterestReport } from '@books/shared';
import { useState } from 'react';

import { getLoanInterest } from '../../shared/api/loans.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useLoansTranslation } from '../../shared/i18n/index.js';
import { yearOptions } from '../../shared/lib/financial-years.js';
import { formatMoney } from '../../shared/lib/money.js';
import { ApiErrorState, PlainTable, Select, col } from '../../shared/ui/index.js';

/** `/loans/interest`: interest and principal paid on each loan in one financial year. */
export function LoanInterestPage() {
  const { t } = useLoansTranslation();
  const [year, setYear] = useState<string | undefined>(undefined);
  const current = useModuleQuery(['loans', 'interest', 'current'], (signal) => getLoanInterest(undefined, signal));
  const query = useModuleQuery(['loans', 'interest', year ?? 'current'], (signal) => getLoanInterest(year, signal));
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('loans:tab.interest')} />;
  const report = query.data;
  return (
    <div className="flex flex-col gap-4">
      <Select aria-label={t('loans:interest.year')} className="w-40" options={yearOptions(current.data?.fyStart)} value={report?.fyStart ?? ''} onValueChange={setYear} />
      <PlainTable<LoanInterestReport['rows'][number]>
        tableId="loans.interest"
        rows={report?.rows ?? []}
        loading={query.isLoading}
        emptyTitle={t('loans:interest.empty')}
        totals={report && report.rows.length > 0 ? { label: t('loans:interest.total'), cells: { interest: formatMoney(report.totalInterest) } } : undefined}
        columns={[
          col('loan', t('loans:col.loan'), (r) => r.name, { mobile: 'title' }),
          col('opening', t('loans:col.opening'), (r) => formatMoney(r.opening), { kind: 'money' }),
          col('borrowed', t('loans:col.borrowed'), (r) => formatMoney(r.borrowed), { kind: 'money' }),
          col('principal', t('loans:col.principal'), (r) => formatMoney(r.principalPaid), { kind: 'money' }),
          col('interest', t('loans:col.interest'), (r) => formatMoney(r.interestPaid), { kind: 'money' }),
          col('charges', t('loans:col.charges'), (r) => formatMoney(r.chargesPaid), { kind: 'money' }),
          col('closing', t('loans:col.closing'), (r) => formatMoney(r.closing), { kind: 'money' }),
        ]}
      />
    </div>
  );
}
