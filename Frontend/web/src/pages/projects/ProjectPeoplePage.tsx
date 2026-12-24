import { projectPersonBody } from '@books/shared';
import type { ProjectPersonView } from '@books/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { createProjectPerson, listProjectPeople, updateProjectPerson } from '../../shared/api/projects.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useProjectsTranslation } from '../../shared/i18n/index.js';
import { formatMoney } from '../../shared/lib/money.js';
import { ApiErrorState, Button, Can, Drawer, PlainTable, Form, StatusChip, col, toast } from '../../shared/ui/index.js';

/** `/projects/people`: who works on projects and at what hourly rates. */
export function ProjectPeoplePage() {
  const { t } = useProjectsTranslation();
  const canEdit = usePermission('projects.approve');
  const [open, setOpen] = useState<ProjectPersonView | 'new' | null>(null);
  const query = useModuleQuery(['projects', 'people'], listProjectPeople);
  const current = open === 'new' || open === null ? undefined : open;
  const save = useModuleMutation((body: Parameters<typeof createProjectPerson>[0]) => (current ? updateProjectPerson(current.id, { ...body, version: current.version }) : createProjectPerson(body)));
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('projects:tab.people')} />;
  return (
    <div className="flex flex-col gap-4">
      <Can permission="projects.approve">
        <Button className="self-end" onClick={() => setOpen('new')}>
          <Plus aria-hidden="true" className="h-4 w-4" />
          {t('projects:people.new')}
        </Button>
      </Can>
      <PlainTable<ProjectPersonView>
        tableId="projects.people"
        rows={query.data?.data ?? []}
        loading={query.isLoading}
        emptyTitle={t('projects:people.emptyTitle')}
        emptyBody={t('projects:people.emptyBody')}
        {...(canEdit ? { onRowClick: setOpen } : {})}
        columns={[
          col('name', t('projects:field.person'), (r) => <span className="font-medium">{r.name}</span>, { mobile: 'title' }),
          col('billRate', t('projects:people.billRate'), (r) => formatMoney(r.billRate), { kind: 'money' }),
          col('costRate', t('projects:people.costRate'), (r) => (r.costRate === null ? '—' : formatMoney(r.costRate)), { kind: 'money' }),
          col('active', t('projects:field.status'), (r) => <StatusChip tone={r.active ? 'success' : 'neutral'}>{t(r.active ? 'projects:people.active' : 'projects:people.inactive')}</StatusChip>, { kind: 'status' }),
        ]}
      />
      <Drawer open={open !== null} onOpenChange={(o) => (o ? undefined : setOpen(null))} size="sm" title={t(current ? 'projects:people.edit' : 'projects:people.new')} {...(current ? { description: t('projects:people.note') } : {})}>
        <Form
          columns={1}
          schema={projectPersonBody}
          initialValues={{ name: current?.name ?? '', billRate: current?.billRate ?? '', costRate: current?.costRate ?? '', active: current?.active ?? true }}
          onCancel={() => setOpen(null)}
          onSubmit={async (body) => {
            await save.mutateAsync(body);
            toast({ tone: 'success', title: t('common:record.saved') });
            setOpen(null);
          }}
          fields={[
            { name: 'name', label: t('projects:field.person'), type: 'text', required: true, validation: { maxLength: 120 } },
            { name: 'billRate', label: t('projects:people.billRate'), type: 'rate' },
            { name: 'costRate', label: t('projects:people.costRate'), type: 'rate' },
            { name: 'active', label: t('projects:people.active'), type: 'checkbox', show: () => current !== undefined },
          ]}
        />
      </Drawer>
    </div>
  );
}
