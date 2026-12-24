import { useTaskPeople } from '../../../entities/firm-task/index.js';
import { useTasksTranslation } from '../../../shared/i18n/index.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import { Combobox } from '../../../shared/ui/index.js';

interface AssigneePickerProps {
  /** Only people who can open this client are offered. */
  companyId: string | null;
  /** Who has the task now. They stay in the list even after leaving the client or the firm. */
  current: { id: string; name: string } | null;
  value: string | null;
  onChange: (next: string | null) => void;
  disabled: boolean;
  /** Wired by the form. */
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

export function AssigneePicker({ companyId, current, onChange, ...control }: AssigneePickerProps) {
  const { t } = useTasksTranslation();
  const userId = useSessionStore((state) => state.user?.id ?? null);
  const people = useTaskPeople(companyId);
  const options = (people.data?.people ?? []).map((p) => ({
    value: p.id,
    label: p.id === userId ? t('tasks:people.me', { name: p.name }) : p.name,
    hint: t('tasks:people.open', { count: p.openTasks }),
  }));
  if (current && !options.some((o) => o.value === current.id)) options.unshift({ value: current.id, label: current.name, hint: '' });
  return (
    <Combobox {...control} options={options} clearable loading={people.isLoading} placeholder={t('tasks:unassigned')} emptyText={t('tasks:people.none')} onValueChange={onChange} />
  );
}
