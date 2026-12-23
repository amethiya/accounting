import type { ProjectHoursRow } from '@books/shared';
import { useState } from 'react';

import { getProjectHours } from '../../shared/api/projects.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useProjectsTranslation } from '../../shared/i18n/index.js';
import { isIsoDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity } from '../../shared/lib/money.js';
import { ApiErrorState, FormField, Input, PlainTable, col } from '../../shared/ui/index.js';

/** `/projects/hours`: who spent how long on what. */
export function ProjectHoursPage() {
  const { t } = useProjectsTranslation();
  const [range, setRange] = useState({ from: `${todayIso().slice(0, 7)}-01`, to: todayIso() });
  const valid = isIsoDate(range.from) && isIsoDate(range.to) && range.from <= range.to;
  const query = useModuleQuery(['projects', 'hours', range], (signal) => getProjectHours(range, signal), valid);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <FormField label={t('projects:report.from')}>
          <Input type="date" value={range.from} onChange={(e) => setRange((p) => ({ ...p, from: e.target.value }))} />
        </FormField>
        <FormField label={t('projects:report.to')}>
          <Input type="date" value={range.to} onChange={(e) => setRange((p) => ({ ...p, to: e.target.value }))} />
        </FormField>
      </div>
      {query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('projects:tab.hours')} />
      ) : (
        <PlainTable<ProjectHoursRow>
          tableId="projects.hours"
          rows={query.data?.data ?? []}
          loading={query.isLoading}
          getRowId={(r) => `${r.person.id}${r.project.id}`}
          emptyTitle={t('projects:time.empty')}
          columns={[
            col('person', t('projects:field.person'), (r) => r.person.name, { mobile: 'title' }),
            col('project', t('projects:field.project'), (r) => r.project.name, { mobile: 'subtitle' }),
            col('hours', t('projects:field.hours'), (r) => formatQuantity(r.hours), { kind: 'number' }),
            col('billable', t('projects:report.billable'), (r) => formatQuantity(r.billableHours), { kind: 'number' }),
            col('amount', t('projects:field.amount'), (r) => formatMoney(r.amount), { kind: 'money' }),
          ]}
        />
      )}
    </div>
  );
}
