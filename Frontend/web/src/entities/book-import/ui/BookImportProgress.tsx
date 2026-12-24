import type { BookImportView } from '@books/shared';

import { useBookImportTranslation } from '../../../shared/i18n/index.js';
import { formatCount } from '../../../shared/lib/format-count.js';
import { Spinner, cn } from '../../../shared/ui/index.js';

/** What the server is doing now, with a count once there is one. */
export function BookImportProgress({ view }: { view: Pick<BookImportView, 'purpose' | 'status' | 'progressDone' | 'progressTotal'> }) {
  const { t } = useBookImportTranslation();
  const stage = view.status === 'queued' || view.status === 'reading' ? 'reading' : view.status === 'undo_queued' || view.status === 'undoing' ? 'undoing' : 'importing';
  const counted = view.progressTotal > 0;
  const percent = counted ? Math.min(100, Math.round((view.progressDone * 100) / view.progressTotal)) : undefined;
  return (
    <div aria-live="polite" className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-6">
      <div className="flex items-center gap-2 text-base font-medium text-text">
        <Spinner className="size-4" />
        {stage === 'importing' ? t(`bookImport:purpose.${view.purpose}.importing`) : t(`bookImport:progress.${stage}`)}
      </div>
      <div
        role="progressbar"
        aria-label={t('bookImport:progress.label')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 overflow-hidden rounded-full bg-surface-muted"
      >
        <div className={cn('h-full rounded-full bg-primary', counted ? undefined : 'w-1/2 motion-safe:animate-pulse')} style={counted ? { width: `${percent}%` } : undefined} />
      </div>
      {counted ? (
        <p className="text-sm tabular-nums text-text-muted">
          {t('bookImport:progress.count', { done: formatCount(view.progressDone), total: formatCount(view.progressTotal) })}
        </p>
      ) : null}
      <p className="text-sm text-text-muted">{t(`bookImport:purpose.${view.purpose}.leave`)}</p>
    </div>
  );
}
