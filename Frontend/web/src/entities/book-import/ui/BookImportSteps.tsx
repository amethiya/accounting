import { Check } from 'lucide-react';

import { useBookImportTranslation } from '../../../shared/i18n/index.js';
import { cn } from '../../../shared/ui/index.js';
import { BOOK_IMPORT_STEPS } from '../model/steps.js';
import type { BookImportStep } from '../model/steps.js';

export interface BookImportStepsProps {
  current: BookImportStep;
  /** Every step is behind the person (the books are in). */
  finished?: boolean;
}

/** Upload, Answer, Check, Bring in: where the person stands. */
export function BookImportSteps({ current, finished = false }: BookImportStepsProps) {
  const { t } = useBookImportTranslation();
  const at = BOOK_IMPORT_STEPS.indexOf(current);
  return (
    <ol aria-label={t('bookImport:steps.label')} className="flex flex-wrap items-center gap-x-6 gap-y-2">
      {BOOK_IMPORT_STEPS.map((step, i) => {
        const done = finished || i < at;
        const active = !finished && i === at;
        return (
          <li key={step} aria-current={active ? 'step' : undefined} className={cn('flex items-center gap-2 text-sm', active ? 'font-semibold text-text' : 'text-text-muted')}>
            <span
              aria-hidden="true"
              className={cn(
                'flex size-6 items-center justify-center rounded-full border text-xs',
                done ? 'border-success bg-success-subtle text-success' : active ? 'border-primary bg-primary text-primary-foreground' : 'border-border-strong bg-surface',
              )}
            >
              {done ? <Check className="size-3.5" /> : i + 1}
            </span>
            {t(`bookImport:steps.${step}`)}
          </li>
        );
      })}
    </ol>
  );
}
