import type { ProjectTimeView } from '@books/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { TimeForm } from './TimeForm.js';
import { listProjectTime, removeProjectTime } from '../../shared/api/projects.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useProjectsTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity } from '../../shared/lib/money.js';
import { Button, Can, Checkbox, ConfirmAction, Drawer, RecordTable, col, toast } from '../../shared/ui/index.js';

/** `/projects/time`: every logged hour, newest first. */
export function ProjectTimePage() {
  const { t } = useProjectsTranslation();
  const [open, setOpen] = useState<ProjectTimeView | 'new' | null>(null);
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['show'] });
  const show = list.filters.show === 'unbilled' ? 'unbilled' : 'all';
  const params = { page: list.page, pageSize: list.pageSize, show };
  const query = useModuleQuery(['projects', 'time', params], (signal) => listProjectTime(params, signal));
  const remove = useModuleMutation(removeProjectTime);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm text-text">
          <Checkbox checked={show === 'unbilled'} onChange={(e) => list.setFilter('show', e.target.checked ? 'unbilled' : null)} />
          {t('projects:time.unbilled')}
        </label>
        <Can permission="projects.create">
          <Button onClick={() => setOpen('new')}>
            <Plus aria-hidden="true" className="h-4 w-4" />
            {t('projects:time.log')}
          </Button>
        </Can>
      </div>
      <RecordTable<ProjectTimeView>
        tableId="projects.time"
        query={query}
        list={list}
        what={t('projects:tab.time')}
        emptyTitle={t('projects:time.empty')}
        columns={[
          col('project', t('projects:field.project'), (r) => r.project.name, { mobile: 'title' }),
          col('person', t('projects:field.person'), (r) => r.person.name, { mobile: 'subtitle' }),
          col('date', t('projects:field.date'), (r) => formatDate(r.date), { kind: 'date' }),
          col('hours', t('projects:field.hours'), (r) => formatQuantity(r.hours), { kind: 'number' }),
          col('note', t('projects:field.note'), (r) => r.note ?? '—'),
          col('amount', t('projects:field.amount'), (r) => (r.billable ? formatMoney(r.amount) : t('projects:time.notCharged')), { kind: 'money' }),
          col('actions', t('common:record.actions'), (r) =>
            r.invoice ? (
              <Link className="text-primary hover:underline" to={`/sales/invoices/${r.invoice.id}`}>
                {r.invoice.number ?? t('projects:field.invoice')}
              </Link>
            ) : (
              <Can permission="projects.edit">
                <span className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setOpen(r)}>
                    {t('projects:time.edit')}
                  </Button>
                  <ConfirmAction size="sm" variant="ghost" danger label={t('projects:time.remove')} body={t('projects:time.removeBody')} onConfirm={() => remove.mutateAsync(r.id)} />
                </span>
              </Can>
            ),
          ),
        ]}
      />
      <Drawer open={open !== null} onOpenChange={(o) => (o ? undefined : setOpen(null))} title={t(open === 'new' ? 'projects:time.log' : 'projects:time.edit')}>
        <TimeForm
          row={open === 'new' || open === null ? undefined : open}
          onCancel={() => setOpen(null)}
          onDone={() => {
            toast({ tone: 'success', title: t('common:record.saved') });
            setOpen(null);
          }}
        />
      </Drawer>
    </div>
  );
}
