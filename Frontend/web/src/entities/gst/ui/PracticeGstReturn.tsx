import type { PracticeGstReturnCell } from '@books/shared';

import { GstReturnStatusChip } from './GstReturnStatusChip.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { StatusChip } from '../../../shared/ui/index.js';

/** One return of one client: the status chip, then when it was filed, or when it is (or was) due. */
export function PracticeGstReturn({ cell }: { cell: PracticeGstReturnCell | null }) {
  const { t } = useGstTranslation();
  if (!cell) return <span className="text-text-subtle">—</span>;
  if (cell.overdue) {
    return (
      <span className="flex flex-col items-start gap-0.5">
        <StatusChip tone="danger">{t('gst:practice.overdue')}</StatusChip>
        <span className="text-xs font-medium tabular-nums text-danger">
          {t(cell.status === 'prepared' ? 'gst:practice.wasDuePrepared' : 'gst:practice.wasDue', { date: formatDate(cell.due) })}
        </span>
      </span>
    );
  }
  return (
    <span className="flex flex-col items-start gap-0.5">
      <GstReturnStatusChip status={cell.status} />
      <span className="text-xs tabular-nums text-text-muted">
        {cell.status === 'filed'
          ? cell.filedOn
            ? t('gst:returnStatus.filedOn', { date: formatDate(cell.filedOn) })
            : null
          : t('gst:returnStatus.due', { date: formatDate(cell.due) })}
      </span>
    </span>
  );
}
