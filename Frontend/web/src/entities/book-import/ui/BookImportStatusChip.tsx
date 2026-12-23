import type { BookImportStatus } from '@books/shared';

import { useBookImportTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';
import type { StatusChipTone } from '../../../shared/ui/index.js';

const TONE: Record<BookImportStatus, StatusChipTone> = {
  queued: 'info',
  reading: 'info',
  ready: 'warning',
  import_queued: 'info',
  importing: 'info',
  completed: 'success',
  undo_queued: 'info',
  undoing: 'info',
  undone: 'neutral',
  failed: 'danger',
  discarded: 'neutral',
};

export function BookImportStatusChip({ status }: { status: BookImportStatus }) {
  const { t } = useBookImportTranslation();
  return <StatusChip tone={TONE[status]}>{t(`bookImport:status.${status}`)}</StatusChip>;
}
