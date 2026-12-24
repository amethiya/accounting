import { useTasksTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { StatusChip } from '../../../shared/ui/index.js';

export interface TaskDueProps {
  dueOn: string | null;
  overdue: boolean;
  dueSoon?: boolean;
}

/** A due date with a chip that says "Overdue" or "Due soon" in words, so colour is never the only signal. */
export function TaskDue({ dueOn, overdue, dueSoon = false }: TaskDueProps) {
  const { t } = useTasksTranslation();
  if (dueOn === null) return <span className="text-text-subtle">{t('tasks:due.none')}</span>;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums">
      <span className={overdue ? 'font-medium text-danger' : undefined}>{formatDate(dueOn)}</span>
      {overdue ? (
        <StatusChip tone="danger" dot={false}>
          {t('tasks:due.overdue')}
        </StatusChip>
      ) : dueSoon ? (
        <StatusChip tone="warning" dot={false}>
          {t('tasks:due.soon')}
        </StatusChip>
      ) : null}
    </span>
  );
}
