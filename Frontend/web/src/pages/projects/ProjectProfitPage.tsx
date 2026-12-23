import { PROFIT_FIGURE_KEYS } from '@books/shared';
import type { ProjectProfitRow } from '@books/shared';
import { useNavigate } from 'react-router-dom';

import { getProjectProfit } from '../../shared/api/projects.js';
import { useAllPermissions } from '../../shared/hooks/useAllPermissions.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useProjectsTranslation } from '../../shared/i18n/index.js';
import { compareMoney, formatMoney, sumMoney } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, PlainTable, StatusChip, col } from '../../shared/ui/index.js';

/** `/projects/profit`: every project side by side. */
export function ProjectProfitPage() {
  const { t } = useProjectsTranslation();
  const navigate = useNavigate();
  const allowed = useAllPermissions(PROFIT_FIGURE_KEYS);
  const query = useModuleQuery(['projects', 'profit'], getProjectProfit, allowed);
  if (!allowed) return <Alert tone="info" title={t('projects:report.noAccess')} />;
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('projects:tab.profit')} />;
  const over = (r: ProjectProfitRow) => r.budgetCost !== null && compareMoney(sumMoney([r.costs, r.timeCost]), r.budgetCost) > 0;
  return (
    <PlainTable<ProjectProfitRow>
      tableId="projects.profit"
      rows={query.data?.data ?? []}
      loading={query.isLoading}
      emptyTitle={t('projects:report.empty')}
      onRowClick={(r) => navigate(`/projects/list/${r.id}`)}
      columns={[
        col('name', t('projects:field.name'), (r) => <span className="font-medium">{r.name}</span>, { mobile: 'title' }),
        col('revenue', t('projects:detail.revenue'), (r) => formatMoney(r.revenue), { kind: 'money' }),
        col('costs', t('projects:detail.costs'), (r) => formatMoney(r.costs), { kind: 'money' }),
        col('timeCost', t('projects:detail.timeCost'), (r) => formatMoney(r.timeCost), { kind: 'money' }),
        col('profit', t('projects:detail.profit'), (r) => formatMoney(r.profit), { kind: 'money' }),
        col('budget', t('projects:field.budgetCost'), (r) => (r.budgetCost ? formatMoney(r.budgetCost) : '—'), { kind: 'money' }),
        col('status', t('projects:field.status'), (r) => (over(r) ? <StatusChip tone="danger">{t('projects:report.overBudget')}</StatusChip> : <StatusChip tone="neutral">{t(`projects:status.${r.status}`)}</StatusChip>), { kind: 'status' }),
      ]}
    />
  );
}
