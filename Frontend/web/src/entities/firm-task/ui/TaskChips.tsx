import type { TaskPriority, TaskStatus } from '@books/shared';

import { useTasksTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';
import type { StatusChipTone } from '../../../shared/ui/index.js';

const STATUS_TONE: Record<TaskStatus, StatusChipTone> = { pending: 'neutral', in_progress: 'info', done: 'success' };

export function TaskStatusChip({ status }: { status: TaskStatus }) {
  const { t } = useTasksTranslation();
  return <StatusChip tone={STATUS_TONE[status]}>{t(`tasks:status.${status}`)}</StatusChip>;
}

/** Only an unusual priority is worth a chip. */
export function TaskPriorityChip({ priority }: { priority: TaskPriority }) {
  const { t } = useTasksTranslation();
  if (priority === 'normal') return null;
  return (
    <StatusChip tone={priority === 'high' ? 'warning' : 'neutral'} dot={false}>
      {t(`tasks:priorityChip.${priority}`)}
    </StatusChip>
  );
}
