import {
  TASK_FREQUENCIES,
  TASK_NOTES_MAX,
  TASK_PRIORITIES,
  TASK_RULE_APPLIES,
  TASK_RULE_ASSIGN,
  TASK_RULE_LEAD_DAYS_DEFAULT,
  TASK_RULE_LEAD_DAYS_MAX,
  TASK_TITLE_MAX,
  TASK_TITLE_MIN,
  nextTaskOccurrence,
} from '@books/shared';
import type { CreateTaskRuleBody, TaskRuleSuggestion, TaskRuleView } from '@books/shared';

import { ChosenClients } from './ChosenClients.js';
import type { PickedClient } from '../../../entities/engagement/index.js';
import { taskPeriodLabel, useTaskFirmId, useTaskPeople } from '../../../entities/firm-task/index.js';
import { useTasksTranslation } from '../../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../../shared/lib/dates.js';
import { FormDialog, toast } from '../../../shared/ui/index.js';
import { useTaskRuleMutations } from '../model/useTaskRuleMutations.js';

export interface TaskRuleDialogProps {
  /** The one being changed, or null for a new one. */
  rule: TaskRuleView | null;
  /** A starting point for a new one. */
  suggestion?: TaskRuleSuggestion | null;
  onClose: () => void;
}

/** Set up work that repeats: what, for which clients, how often and when it is due. The next due date is shown while typing. */
export function TaskRuleDialog({ rule, suggestion = null, onClose }: TaskRuleDialogProps) {
  const { t, i18n } = useTasksTranslation();
  const firmId = useTaskFirmId();
  const people = useTaskPeople();
  const { create, update } = useTaskRuleMutations();

  const initialValues = {
    title: rule?.title ?? suggestion?.title ?? '',
    notes: rule?.notes ?? '',
    priority: rule?.priority ?? 'normal',
    frequency: rule?.frequency ?? suggestion?.frequency ?? 'monthly',
    dueDay: String(rule?.dueDay ?? suggestion?.dueDay ?? ''),
    dueMonthOffset: String(rule?.dueMonthOffset ?? suggestion?.dueMonthOffset ?? 1),
    leadDays: String(rule?.leadDays ?? TASK_RULE_LEAD_DAYS_DEFAULT),
    appliesTo: rule?.appliesTo ?? (suggestion ? 'gst' : 'all'),
    companies: (rule?.companies ?? []) as PickedClient[],
    assignTo: rule?.assignTo ?? 'client_staff',
    assigneeId: rule?.assignee?.id ?? '',
  };
  type Values = typeof initialValues;

  const peopleOptions = (people.data?.people ?? []).map((p) => ({ value: p.id, label: p.name, hint: t('tasks:people.open', { count: p.openTasks }) }));
  if (rule?.assignee && !peopleOptions.some((o) => o.value === rule.assignee?.id)) peopleOptions.unshift({ value: rule.assignee.id, label: rule.assignee.name, hint: '' });

  /** "Next one: January, due 11-02-2026." */
  function nextOne({ frequency, dueDay, dueMonthOffset }: Values): string {
    const day = Number(dueDay);
    if (day < 1 || day > 31) return t('tasks:rule.previewWaiting');
    const next = nextTaskOccurrence({ frequency, dueDay: day, dueMonthOffset: Number(dueMonthOffset) }, todayIso());
    return t('tasks:rule.preview', { period: taskPeriodLabel(frequency, next.periodStart, i18n.language), due: formatDate(next.dueOn) });
  }

  async function save({ companies, assigneeId, ...values }: Values) {
    const body: CreateTaskRuleBody = {
      ...values,
      title: values.title.trim(),
      notes: values.notes.trim() || null,
      dueDay: Number(values.dueDay),
      dueMonthOffset: Number(values.dueMonthOffset),
      leadDays: Number(values.leadDays),
      companyIds: values.appliesTo === 'selected' ? companies.map((c) => c.id) : [],
      ...(values.assignTo === 'person' ? { assigneeId } : {}),
      active: rule?.active ?? true,
    };
    const saved = rule ? await update.mutateAsync({ id: rule.id, body: { ...body, expectedVersion: rule.version } }) : await create.mutateAsync(body);
    toast({ tone: 'success', title: saved.created > 0 ? t('tasks:rule.savedWithTasks', { count: saved.created }) : t('tasks:rule.saved') });
    onClose();
  }

  const titleInvalid = t('tasks:form.titleInvalid', { min: TASK_TITLE_MIN, max: TASK_TITLE_MAX });
  const leadDaysInvalid = t('tasks:rule.leadDaysInvalid', { max: TASK_RULE_LEAD_DAYS_MAX });
  return (
    <FormDialog
      size="lg"
      columns={2}
      onClose={onClose}
      title={rule ? t('tasks:rule.editTitle') : t('tasks:rule.newTitle')}
      description={rule ? t('tasks:rule.editDescription') : t('tasks:rule.newDescription')}
      submitLabel={rule ? t('common:actions.save') : t('tasks:rule.create')}
      initialValues={initialValues}
      onSubmit={(_, { values }) => save(values)}
      fields={[
        {
          name: 'title',
          type: 'text',
          wide: true,
          label: t('tasks:form.title'),
          placeholder: t('tasks:rule.titlePlaceholder'),
          required: titleInvalid,
          validation: { minLength: TASK_TITLE_MIN, maxLength: TASK_TITLE_MAX, message: titleInvalid },
        },
        { name: 'frequency', type: 'select', label: t('tasks:rule.frequency'), options: TASK_FREQUENCIES.map((value) => ({ value, label: t(`tasks:frequency.${value}`) })) },
        {
          name: 'dueMonthOffset',
          type: 'select',
          label: t('tasks:rule.offset'),
          options: ({ frequency }) =>
            Array.from({ length: 13 }, (_, n) => ({ value: String(n), label: n === 0 ? t(`tasks:rule.offsetSame.${frequency}`) : t('tasks:rule.offsetAfter', { count: n }) })),
        },
        {
          name: 'dueDay',
          type: 'number',
          label: t('tasks:rule.dueDay'),
          hint: nextOne,
          required: t('tasks:rule.dueDayInvalid'),
          validation: { min: 1, max: 31, message: t('tasks:rule.dueDayInvalid') },
        },
        {
          name: 'leadDays',
          type: 'number',
          label: t('tasks:rule.leadDays'),
          hint: t('tasks:rule.leadDaysHint'),
          required: leadDaysInvalid,
          validation: { min: 1, max: TASK_RULE_LEAD_DAYS_MAX, message: leadDaysInvalid },
        },
        {
          name: 'appliesTo',
          type: 'radioCards',
          wide: true,
          columns: 3,
          label: t('tasks:rule.appliesTo'),
          options: TASK_RULE_APPLIES.map((value) => ({ value, label: t(`tasks:rule.applies.${value}.label`), description: t(`tasks:rule.applies.${value}.hint`) })),
        },
        {
          name: 'companies',
          type: 'custom',
          wide: true,
          label: t('tasks:rule.companies'),
          required: t('tasks:rule.companiesRequired'),
          show: (v) => v.appliesTo === 'selected',
          render: ({ value, onChange }) => <ChosenClients firmId={firmId} value={value as PickedClient[]} onChange={onChange} />,
        },
        {
          name: 'assignTo',
          type: 'select',
          label: t('tasks:rule.assignTo'),
          hint: ({ assignTo }) => (assignTo === 'client_staff' ? t('tasks:rule.assignStaffHint') : undefined),
          options: TASK_RULE_ASSIGN.map((value) => ({ value, label: t(`tasks:rule.assign.${value}`) })),
        },
        {
          name: 'assigneeId',
          type: 'combobox',
          label: t('tasks:rule.person'),
          placeholder: t('tasks:rule.personPlaceholder'),
          emptyText: t('tasks:people.none'),
          required: t('tasks:rule.assigneeRequired'),
          show: (v) => v.assignTo === 'person',
          options: peopleOptions,
          optionsLoading: people.isLoading,
        },
        { name: 'priority', type: 'select', label: t('tasks:form.priority'), options: TASK_PRIORITIES.map((value) => ({ value, label: t(`tasks:priority.${value}`) })) },
        { name: 'notes', type: 'textarea', label: t('tasks:form.notes'), hint: t('tasks:rule.notesHint'), validation: { maxLength: TASK_NOTES_MAX } },
      ]}
    />
  );
}
