import type { StatementUploadStatus } from '@books/shared';
import { Check } from 'lucide-react';

import { useStatementTranslation } from '../../../shared/i18n/index.js';
import { cn } from '../../../shared/ui/index.js';

const STEPS = ['upload', 'map', 'review'] as const;
type Step = (typeof STEPS)[number];

/** Which step the upload is on. Reading the file is still "Upload"; a parsed file is ready to review. */
function currentStep(status: StatementUploadStatus): number {
  if (status === 'needs_mapping') return 1;
  if (status === 'parsed') return 2;
  return 0;
}

/**
 * Upload > Map columns > Review (T-4011 D2). Steps before the current one show a tick; a failed or
 * discarded upload marks no step as done past the one it stopped at. Always text plus a number,
 * so colour is never the only signal.
 */
export function UploadStepper({ status }: { status: StatementUploadStatus }) {
  const { t } = useStatementTranslation();
  const current = currentStep(status);
  const stopped = status === 'failed' || status === 'discarded';
  return (
    <ol aria-label={t('statement:upload.stepper.label')} className="flex items-center gap-2 rounded-lg border border-border bg-surface p-3">
      {STEPS.map((step: Step, index) => {
        const done = index < current || (status === 'parsed' && index === 2);
        const active = index === current && !done && !stopped;
        return (
          <li
            key={step}
            aria-current={active ? 'step' : undefined}
            className="flex min-w-0 flex-1 items-center gap-2 last:flex-none sm:last:flex-1"
          >
            <span
              aria-hidden="true"
              className={cn(
                'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums',
                done ? 'bg-success text-success-foreground' : active ? 'bg-primary text-primary-foreground' : 'bg-surface-muted text-text-muted',
              )}
            >
              {done ? <Check className="h-3.5 w-3.5" /> : index + 1}
            </span>
            <span className={cn('truncate text-sm', active ? 'font-semibold text-text' : 'text-text-muted')}>
              {t(`statement:upload.stepper.step.${step}`)}
            </span>
            {index < STEPS.length - 1 ? <span aria-hidden="true" className="hidden h-px flex-1 bg-border sm:block" /> : null}
          </li>
        );
      })}
    </ol>
  );
}
