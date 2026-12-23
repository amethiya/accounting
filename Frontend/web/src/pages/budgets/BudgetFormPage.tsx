import { Target } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';

import { useBudget, useBudgetList } from '../../entities/budget/index.js';
import { BudgetForm } from '../../features/upsert-budget/index.js';
import { useBudgetsTranslation } from '../../shared/i18n/index.js';
import { todayIso } from '../../shared/lib/dates.js';
import { ApiErrorState, PageHeader, Skeleton } from '../../shared/ui/index.js';

/** `/budgets/new` and `/budgets/:id/edit`. */
export function BudgetFormPage() {
  const { t } = useBudgetsTranslation();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const list = useBudgetList();
  const detail = useBudget(id ?? null);
  const error = list.error ?? detail.error;
  const back = () => void navigate(id ? `/budgets/${id}` : '/budgets');

  // The latest year that has already started; the list also offers the next one.
  const today = todayIso();
  const currentYear = list.data?.years.find((y) => y.yearStart <= today) ?? list.data?.years[0];
  const ready = list.data && currentYear && (!id || detail.data);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader icon={Target} title={id ? t('budgets:form.edit') : t('budgets:form.create')} description={t('budgets:form.description')} />
      {error ? (
        <ApiErrorState
          error={error}
          onRetry={() => {
            void list.refetch();
            if (id) void detail.refetch();
          }}
          what={t('budgets:list.what')}
        />
      ) : ready ? (
        <BudgetForm
          key={detail.data ? `${detail.data.id}:${detail.data.version}` : 'new'}
          budget={detail.data ?? null}
          options={list.data}
          defaultYearStart={currentYear.yearStart}
          onSaved={(savedId) => void navigate(`/budgets/${savedId}`)}
          onCancel={back}
        />
      ) : (
        <Skeleton className="h-64 w-full" />
      )}
    </div>
  );
}
