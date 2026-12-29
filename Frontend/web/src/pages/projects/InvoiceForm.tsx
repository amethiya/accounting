import { projectInvoiceBody } from '@books/shared';
import type { ProjectDetail, ProjectInvoiceBody } from '@books/shared';

import { ItemPicker } from '../../entities/item/index.js';
import type { ItemOption } from '../../entities/item/index.js';
import { listProjectTime } from '../../shared/api/projects.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useProjectsTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity, sumMoney } from '../../shared/lib/money.js';
import { CardSkeleton, Checkbox, Form } from '../../shared/ui/index.js';

/** Bills time that is waiting, a fixed amount, or both. Everything unbilled starts ticked. */
export function InvoiceForm({ project, onSubmit, onCancel }: { project: ProjectDetail; onSubmit: (body: ProjectInvoiceBody) => Promise<unknown>; onCancel: () => void }) {
  const { t } = useProjectsTranslation();
  const params = { page: 1, pageSize: 100, projectId: project.id, show: 'unbilled' };
  const query = useModuleQuery(['projects', 'time', params], (signal) => listProjectTime(params, signal));
  if (!query.data) return <CardSkeleton className="h-40" />;
  const rows = query.data.data;
  return (
    <Form
      columns={1}
      schema={projectInvoiceBody}
      initialValues={{ itemId: null as ItemOption | null, fixedAmount: '', description: project.name, timeIds: project.billing === 'time' ? rows.map((r) => r.id) : ([] as string[]) }}
      submitLabel={t('projects:invoice.action')}
      onCancel={onCancel}
      onSubmit={onSubmit}
      fields={[
        { name: 'itemId', label: t('projects:invoice.item'), type: 'custom', required: true, hint: t('projects:invoice.itemHint'), render: ({ value, onChange }) => <ItemPicker itemType="service" value={value as ItemOption | null} onChange={onChange} /> },
        { name: 'description', label: t('projects:invoice.description'), type: 'text', validation: { maxLength: 300 } },
        { name: 'fixedAmount', label: t('projects:invoice.fixed'), type: 'money', hint: t('projects:invoice.fixedHint') },
      ]}
    >
      {({ values: v, set }) => (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold text-text">{t('projects:invoice.time')}</legend>
          {rows.length === 0 ? <p className="text-sm text-text-muted">{t('projects:invoice.noTime')}</p> : null}
          {rows.map((r) => (
            <label key={r.id} className="flex items-start gap-3 rounded-md border border-border p-3 text-sm">
              <Checkbox checked={v.timeIds.includes(r.id)} onChange={(e) => set({ timeIds: e.target.checked ? [...v.timeIds, r.id] : v.timeIds.filter((x) => x !== r.id) })} />
              <span className="min-w-0 flex-1">
                {r.person.name}, {formatDate(r.date)}, {formatQuantity(r.hours)}
                {r.note ? <span className="block text-text-muted">{r.note}</span> : null}
              </span>
              <span className="num">{formatMoney(r.amount)}</span>
            </label>
          ))}
          <p className="flex justify-between border-t border-border pt-2 text-sm font-semibold">
            <span>{t('projects:invoice.selected')}</span>
            <span className="num">{formatMoney(sumMoney(['0.00', ...rows.filter((r) => v.timeIds.includes(r.id)).map((r) => r.amount)]))}</span>
          </p>
        </fieldset>
      )}
    </Form>
  );
}
