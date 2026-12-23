import { PROJECT_STATUSES } from '@books/shared';
import type { ProjectView } from '@books/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { ProjectForm } from './ProjectForm.js';
import { createProject, listProjects } from '../../shared/api/projects.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useProjectsTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity } from '../../shared/lib/money.js';
import { Button, Can, Drawer, FilterBar, RecordTable, SegmentedControl, StatusChip, col, toast } from '../../shared/ui/index.js';

/** `/projects/list`. */
export function ProjectsPage() {
  const { t } = useProjectsTranslation();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['show'] });
  const status = list.filters.show ?? 'active';
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined, status };
  const query = useModuleQuery(['projects', 'list', params], (signal) => listProjects(params, signal));
  const create = useModuleMutation(createProject);
  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        search={{ value: list.searchInput, onChange: list.setSearchInput, placeholder: t('projects:list.search') }}
        actions={
          <Can permission="projects.create">
            <Button type="button" onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t('projects:list.new')}
            </Button>
          </Can>
        }
      >
        <SegmentedControl
          aria-label={t('projects:field.status')}
          options={([...PROJECT_STATUSES, 'all'] as const).map((v) => ({ value: v, label: t(`projects:status.${v}`) }))}
          value={status}
          onValueChange={(v) => list.setFilter('show', v === 'active' ? null : v)}
        />
      </FilterBar>
      <RecordTable<ProjectView>
        tableId="projects.list"
        query={query}
        list={list}
        what={t('projects:what')}
        emptyTitle={t('projects:list.emptyTitle')}
        emptyBody={t('projects:list.emptyBody')}
        onRowClick={(r) => navigate(`/projects/list/${r.id}`)}
        columns={[
          col('name', t('projects:field.name'), (r) => <span className="font-medium">{r.name}</span>, { mobile: 'title' }),
          col('code', t('projects:field.code'), (r) => r.code, { mobile: 'subtitle' }),
          col('customer', t('projects:field.customer'), (r) => r.customer?.name ?? '—'),
          col('endOn', t('projects:field.endOn'), (r) => (r.endOn ? formatDate(r.endOn) : '—'), { kind: 'date' }),
          col('hours', t('projects:field.hours'), (r) => formatQuantity(r.hours), { kind: 'number' }),
          col('unbilled', t('projects:field.unbilled'), (r) => formatMoney(r.unbilled), { kind: 'money' }),
          col('status', t('projects:field.status'), (r) => <StatusChip tone={r.status === 'active' ? 'info' : r.status === 'done' ? 'success' : 'neutral'}>{t(`projects:status.${r.status}`)}</StatusChip>, { kind: 'status' }),
        ]}
      />
      <Drawer open={adding} onOpenChange={setAdding} size="lg" title={t('projects:list.new')}>
        <ProjectForm
          onCancel={() => setAdding(false)}
          onSubmit={async (body) => {
            const project = await create.mutateAsync(body);
            toast({ tone: 'success', title: t('common:record.saved') });
            navigate(`/projects/list/${project.id}`);
          }}
        />
      </Drawer>
    </div>
  );
}
