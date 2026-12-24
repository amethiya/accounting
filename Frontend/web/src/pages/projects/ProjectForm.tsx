import { PROJECT_STATUSES, projectBody } from '@books/shared';
import type { ProjectBody, ProjectDetail } from '@books/shared';

import { PartySelect } from '../../entities/party/index.js';
import type { PartyOption } from '../../entities/party/index.js';
import { useProjectsTranslation } from '../../shared/i18n/index.js';
import { Form } from '../../shared/ui/index.js';

export function ProjectForm({ project: p, onSubmit, onCancel }: { project?: ProjectDetail | undefined; onSubmit: (body: ProjectBody) => Promise<unknown>; onCancel: () => void }) {
  const { t } = useProjectsTranslation();
  return (
    <Form
      schema={projectBody}
      initialValues={{
        name: p?.name ?? '',
        customerId: (p?.customer ?? null) as PartyOption | null,
        billing: (p?.billing ?? 'time') as string,
        status: (p?.status ?? 'active') as string,
        startOn: p?.startOn ?? '',
        endOn: p?.endOn ?? '',
        contractValue: p?.contractValue ?? '',
        budgetCost: p?.budgetCost ?? '',
        budgetHours: p?.budgetHours ?? '',
        notes: p?.notes ?? '',
      }}
      onSubmit={onSubmit}
      onCancel={onCancel}
      fields={[
        { name: 'name', label: t('projects:field.name'), type: 'text', required: true, validation: { maxLength: 160 }, wide: true },
        { name: 'customerId', label: t('projects:field.customer'), type: 'custom', render: ({ value, onChange }) => <PartySelect type="customer" value={value as PartyOption | null} onChange={onChange} /> },
        { name: 'billing', label: t('projects:field.billing'), type: 'select', required: true, options: (['time', 'fixed'] as const).map((v) => ({ value: v, label: t(`projects:billing.${v}`) })) },
        { name: 'startOn', label: t('projects:field.startOn'), type: 'date' },
        { name: 'endOn', label: t('projects:field.endOn'), type: 'date' },
        { name: 'contractValue', label: t('projects:field.contractValue'), type: 'money' },
        { name: 'budgetCost', label: t('projects:field.budgetCost'), type: 'money' },
        { name: 'budgetHours', label: t('projects:field.budgetHours'), type: 'quantity' },
        { name: 'status', label: t('projects:field.status'), type: 'select', required: true, show: () => p !== undefined, options: PROJECT_STATUSES.map((v) => ({ value: v, label: t(`projects:status.${v}`) })) },
        { name: 'notes', label: t('projects:field.notes'), type: 'textarea', validation: { maxLength: 1000 } },
      ]}
    />
  );
}
