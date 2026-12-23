import {
  TASK_FREQUENCIES,
  TASK_NOTES_MAX,
  TASK_PRIORITIES,
  TASK_RULE_APPLIES,
  TASK_RULE_ASSIGN,
  TASK_RULE_CLIENTS_MAX,
  TASK_RULE_LEAD_DAYS_DEFAULT,
  TASK_RULE_LEAD_DAYS_MAX,
  TASK_TITLE_MAX,
  TASK_TITLE_MIN,
  nextTaskOccurrence,
} from '@books/shared';
import type { CreateTaskRuleBody, TaskFrequency, TaskPriority, TaskRuleSuggestion, TaskRuleView } from '@books/shared';
import { X } from 'lucide-react';
import { useMemo, useState } from 'react';

import { ClientPicker } from '../../../entities/engagement/index.js';
import type { PickedClient } from '../../../entities/engagement/index.js';
import { taskPeriodLabel, useTaskFirmId, useTaskPeople } from '../../../entities/firm-task/index.js';
import { translateApiError, useTasksTranslation } from '../../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../../shared/lib/dates.js';
import {
  Alert,
  Button,
  Combobox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  RadioCards,
  Select,
  Textarea,
  toast,
} from '../../../shared/ui/index.js';
import { useTaskRuleMutations } from '../model/useTaskRuleMutations.js';

type AppliesTo = (typeof TASK_RULE_APPLIES)[number];
type AssignTo = (typeof TASK_RULE_ASSIGN)[number];

export interface TaskRuleDialogProps {
  /** The one being changed, or null for a new one. */
  rule: TaskRuleView | null;
  /** A starting point for a new one. */
  suggestion?: TaskRuleSuggestion | null;
  onClose: () => void;
}

const wholeNumber = (raw: string): number | null => (/^\d{1,3}$/.test(raw.trim()) ? Number(raw) : null);
const MONTH_CHOICES = Array.from({ length: 13 }, (_, i) => i);

/** Set up work that repeats: what, for which clients, how often and when it is due. The next due date is shown while typing. */
export function TaskRuleDialog({ rule, suggestion = null, onClose }: TaskRuleDialogProps) {
  const { t, i18n } = useTasksTranslation();
  const firmId = useTaskFirmId();
  const people = useTaskPeople();
  const { create, update } = useTaskRuleMutations();

  const [title, setTitle] = useState(rule?.title ?? suggestion?.title ?? '');
  const [notes, setNotes] = useState(rule?.notes ?? '');
  const [priority, setPriority] = useState<TaskPriority>(rule?.priority ?? 'normal');
  const [frequency, setFrequency] = useState<TaskFrequency>(rule?.frequency ?? suggestion?.frequency ?? 'monthly');
  const [dueDayText, setDueDayText] = useState(String(rule?.dueDay ?? suggestion?.dueDay ?? ''));
  const [offset, setOffset] = useState(rule?.dueMonthOffset ?? suggestion?.dueMonthOffset ?? 1);
  const [leadText, setLeadText] = useState(String(rule?.leadDays ?? TASK_RULE_LEAD_DAYS_DEFAULT));
  const [appliesTo, setAppliesTo] = useState<AppliesTo>(rule?.appliesTo ?? (suggestion ? 'gst' : 'all'));
  const [companies, setCompanies] = useState<PickedClient[]>(rule?.companies ?? []);
  const [assignTo, setAssignTo] = useState<AssignTo>(rule?.assignTo ?? 'client_staff');
  const [assigneeId, setAssigneeId] = useState<string | null>(rule?.assignee?.id ?? null);
  const [showProblems, setShowProblems] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const busy = create.isPending || update.isPending;
  const chosen = useMemo(() => new Set(companies.map((c) => c.id)), [companies]);
  const dueDay = wholeNumber(dueDayText);
  const leadDays = wholeNumber(leadText);
  const dayOk = dueDay !== null && dueDay >= 1 && dueDay <= 31;

  const problems = {
    title: title.trim().length < TASK_TITLE_MIN || title.trim().length > TASK_TITLE_MAX ? t('tasks:form.titleInvalid', { min: TASK_TITLE_MIN, max: TASK_TITLE_MAX }) : null,
    dueDay: dayOk ? null : t('tasks:rule.dueDayInvalid'),
    leadDays: leadDays !== null && leadDays >= 1 && leadDays <= TASK_RULE_LEAD_DAYS_MAX ? null : t('tasks:rule.leadDaysInvalid', { max: TASK_RULE_LEAD_DAYS_MAX }),
    companies: appliesTo === 'selected' && companies.length === 0 ? t('tasks:rule.companiesRequired') : null,
    assignee: assignTo === 'person' && assigneeId === null ? t('tasks:rule.assigneeRequired') : null,
  };
  const errorOf = (problem: string | null) => (showProblems && problem ? { error: problem } : {});
  const next = dayOk ? nextTaskOccurrence({ frequency, dueDay, dueMonthOffset: offset }, todayIso()) : null;

  const peopleOptions = (people.data?.people ?? []).map((p) => ({ value: p.id, label: p.name, hint: t('tasks:people.open', { count: p.openTasks }) }));
  if (rule?.assignee && !peopleOptions.some((o) => o.value === rule.assignee?.id)) peopleOptions.unshift({ value: rule.assignee.id, label: rule.assignee.name, hint: '' });

  async function submit() {
    setShowProblems(true);
    setError(null);
    if (Object.values(problems).some((p) => p !== null) || dueDay === null || leadDays === null) return;
    const body: CreateTaskRuleBody = {
      title: title.trim(),
      notes: notes.trim() || null,
      priority,
      frequency,
      dueDay,
      dueMonthOffset: offset,
      leadDays,
      appliesTo,
      companyIds: appliesTo === 'selected' ? companies.map((c) => c.id) : [],
      assignTo,
      ...(assignTo === 'person' ? { assigneeId } : {}),
      active: rule?.active ?? true,
    };
    try {
      const saved = rule ? await update.mutateAsync({ id: rule.id, body: { ...body, expectedVersion: rule.version } }) : await create.mutateAsync(body);
      toast({ tone: 'success', title: saved.created > 0 ? t('tasks:rule.savedWithTasks', { count: saved.created }) : t('tasks:rule.saved') });
      onClose();
    } catch (e) {
      setError(translateApiError(e));
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] max-h-[100dvh] overflow-y-auto sm:max-w-[720px] max-sm:h-[100dvh] max-sm:w-screen max-sm:max-w-none max-sm:rounded-none">
        <DialogHeader>
          <DialogTitle>{rule ? t('tasks:rule.editTitle') : t('tasks:rule.newTitle')}</DialogTitle>
          <DialogDescription>{rule ? t('tasks:rule.editDescription') : t('tasks:rule.newDescription')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <FormField label={t('tasks:form.title')} required {...errorOf(problems.title)}>
            <Input value={title} maxLength={TASK_TITLE_MAX} disabled={busy} placeholder={t('tasks:rule.titlePlaceholder')} onChange={(e) => setTitle(e.target.value)} />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-3">
            <FormField label={t('tasks:rule.frequency')}>
              <Select value={frequency} disabled={busy} options={TASK_FREQUENCIES.map((value) => ({ value, label: t(`tasks:frequency.${value}`) }))} onValueChange={(value) => setFrequency(value as TaskFrequency)} />
            </FormField>
            <FormField label={t('tasks:rule.dueDay')} required {...errorOf(problems.dueDay)}>
              <Input inputMode="numeric" value={dueDayText} disabled={busy} onChange={(e) => setDueDayText(e.target.value)} />
            </FormField>
            <FormField label={t('tasks:rule.offset')}>
              <Select
                value={String(offset)}
                disabled={busy}
                options={MONTH_CHOICES.map((n) => ({ value: String(n), label: n === 0 ? t(`tasks:rule.offsetSame.${frequency}`) : t('tasks:rule.offsetAfter', { count: n }) }))}
                onValueChange={(value) => setOffset(Number(value))}
              />
            </FormField>
          </div>
          <p className="rounded-md bg-surface-muted px-3 py-2 text-sm text-text" aria-live="polite">
            {next ? t('tasks:rule.preview', { period: taskPeriodLabel(frequency, next.periodStart, i18n.language), due: formatDate(next.dueOn) }) : t('tasks:rule.previewWaiting')}
          </p>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-text">{t('tasks:rule.appliesTo')}</span>
            <RadioCards
              aria-label={t('tasks:rule.appliesTo')}
              columns={3}
              value={appliesTo}
              onValueChange={(value) => setAppliesTo(value as AppliesTo)}
              options={TASK_RULE_APPLIES.map((value) => ({ value, label: t(`tasks:rule.applies.${value}.label`), description: t(`tasks:rule.applies.${value}.hint`) }))}
            />
          </div>
          {appliesTo === 'selected' ? (
            <div className="flex flex-col gap-2">
              <FormField label={t('tasks:rule.companies')} {...errorOf(problems.companies)}>
                <ClientPicker
                  firmId={firmId}
                  value={null}
                  exclude={chosen}
                  disabled={busy || companies.length >= TASK_RULE_CLIENTS_MAX}
                  placeholder={t('tasks:rule.companiesPlaceholder')}
                  emptyText={t('tasks:form.clientEmpty')}
                  onChange={(picked) => {
                    if (picked) setCompanies((prev) => [...prev, picked]);
                  }}
                />
              </FormField>
              {companies.length > 0 ? (
                <ul className="flex max-h-40 flex-wrap gap-2 overflow-y-auto" aria-label={t('tasks:rule.companiesChosen', { count: companies.length })}>
                  {companies.map((c) => (
                    <li key={c.id} className="flex max-w-full items-center gap-1 rounded-full border border-border bg-surface-muted py-0.5 pl-3 pr-1 text-sm">
                      <span className="truncate">{c.name}</span>
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={t('tasks:rule.removeCompany', { name: c.name })}
                        className="rounded-full p-1 text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() => setCompanies((prev) => prev.filter((x) => x.id !== c.id))}
                      >
                        <X aria-hidden="true" className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('tasks:rule.assignTo')} {...(assignTo === 'client_staff' ? { hint: t('tasks:rule.assignStaffHint') } : {})}>
              <Select value={assignTo} disabled={busy} options={TASK_RULE_ASSIGN.map((value) => ({ value, label: t(`tasks:rule.assign.${value}`) }))} onValueChange={(value) => setAssignTo(value as AssignTo)} />
            </FormField>
            {assignTo === 'person' ? (
              <FormField label={t('tasks:rule.person')} required {...errorOf(problems.assignee)}>
                <Combobox options={peopleOptions} value={assigneeId} disabled={busy} loading={people.isLoading} placeholder={t('tasks:rule.personPlaceholder')} emptyText={t('tasks:people.none')} onValueChange={setAssigneeId} />
              </FormField>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('tasks:rule.leadDays')} hint={t('tasks:rule.leadDaysHint')} {...errorOf(problems.leadDays)}>
              <Input inputMode="numeric" value={leadText} disabled={busy} onChange={(e) => setLeadText(e.target.value)} />
            </FormField>
            <FormField label={t('tasks:form.priority')}>
              <Select value={priority} disabled={busy} options={TASK_PRIORITIES.map((value) => ({ value, label: t(`tasks:priority.${value}`) }))} onValueChange={(value) => setPriority(value as TaskPriority)} />
            </FormField>
          </div>
          <FormField label={t('tasks:form.notes')} hint={t('tasks:rule.notesHint')}>
            <Textarea value={notes} rows={3} maxLength={TASK_NOTES_MAX} disabled={busy} onChange={(e) => setNotes(e.target.value)} />
          </FormField>
          {error ? <Alert tone="danger" title={error} /> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" loading={busy} onClick={() => void submit()}>
            {rule ? t('common:actions.save') : t('tasks:rule.create')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
