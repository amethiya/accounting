import type { LoanSummary } from '@books/shared';
import { useNavigate } from 'react-router-dom';

import { getLoanSummary } from '../../shared/api/loans.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useLoansTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { ApiErrorState, PlainTable, StatusChip, col } from '../../shared/ui/index.js';

/** `/loans/due`: overdue instalments and those of the next 30 days, across every loan. */
export function LoansDuePage() {
  const { t } = useLoansTranslation();
  const navigate = useNavigate();
  const query = useModuleQuery(['loans', 'summary'], getLoanSummary);
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('loans:what')} />;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-muted">{t('loans:due.intro')}</p>
      <PlainTable<LoanSummary['upcoming'][number]>
        tableId="loans.due"
        rows={query.data?.upcoming ?? []}
        loading={query.isLoading}
        getRowId={(r) => `${r.loanId}:${r.dueDate}`}
        emptyTitle={t('loans:due.empty')}
        onRowClick={(r) => navigate(`/loans/list/${r.loanId}`)}
        columns={[
          col('due', t('loans:col.dueDate'), (r) => formatDate(r.dueDate), { kind: 'date', mobile: 'subtitle' }),
          col('loan', t('loans:col.loan'), (r) => r.name, { mobile: 'title' }),
          col('principal', t('loans:col.principal'), (r) => formatMoney(r.principal), { kind: 'money' }),
          col('interest', t('loans:col.interest'), (r) => formatMoney(r.interest), { kind: 'money' }),
          col('amount', t('loans:col.amount'), (r) => formatMoney(r.amount), { kind: 'money' }),
          col('late', t('loans:field.status'), (r) => (r.overdue ? <StatusChip tone="danger">{t('loans:col.overdue')}</StatusChip> : null), { kind: 'status' }),
        ]}
      />
    </div>
  );
}
