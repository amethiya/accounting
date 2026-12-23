import { projectTimeBody } from '@books/shared';
import type { ProjectTimeView, RefView } from '@books/shared';

import { createProjectTime, listProjectPeople, listProjects, updateProjectTime } from '../../shared/api/projects.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useProjectsTranslation } from '../../shared/i18n/index.js';
import { todayIso } from '../../shared/lib/dates.js';
import { Form } from '../../shared/ui/index.js';

/** Logs or corrects hours. Give `project` to fix the project, or `row` to correct an entry. */
export function TimeForm({ project, row, onDone, onCancel }: { project?: RefView | undefined; row?: ProjectTimeView | undefined; onDone: () => void; onCancel: () => void }) {
  const { t } = useProjectsTranslation();
  const fixed = project ?? row?.project;
  const people = useModuleQuery(['projects', 'people'], listProjectPeople);
  const params = { page: 1, pageSize: 100, status: 'active' };
  const projects = useModuleQuery(['projects', 'list', params], (signal) => listProjects(params, signal), !fixed);
  const save = useModuleMutation((body: Parameters<typeof createProjectTime>[0]) => (row ? updateProjectTime(row.id, { ...body, version: row.version }) : createProjectTime(body)));
  return (
    <Form
      columns={1}
      schema={projectTimeBody}
      initialValues={{ projectId: fixed?.id ?? '', personId: row?.person.id ?? '', date: row?.date ?? todayIso(), hours: row?.hours ?? '', note: row?.note ?? '', billable: row?.billable ?? true }}
      onCancel={onCancel}
      onSubmit={async (body) => {
        await save.mutateAsync(body);
        onDone();
      }}
      fields={[
        { name: 'projectId', label: t('projects:field.project'), type: 'select', required: true, show: () => !fixed, options: (projects.data?.data ?? []).map((p) => ({ value: p.id, label: p.name })) },
        {
          name: 'personId',
          label: t('projects:field.person'),
          type: 'select',
          required: true,
          options: (people.data?.data ?? []).filter((p) => p.active || p.id === row?.person.id).map((p) => ({ value: p.id, label: p.name })),
        },
        { name: 'date', label: t('projects:field.date'), type: 'date', required: true },
        { name: 'hours', label: t('projects:field.hours'), type: 'quantity', required: true },
        { name: 'note', label: t('projects:field.note'), type: 'textarea', validation: { maxLength: 300 } },
        { name: 'billable', label: t('projects:field.billable'), type: 'checkbox' },
      ]}
    />
  );
}
