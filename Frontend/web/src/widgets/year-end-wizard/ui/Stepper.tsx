import { Check } from 'lucide-react';

import { useYearEndTranslation } from '../../../shared/i18n/index.js';
import { cn } from '../../../shared/ui/index.js';

export const WIZARD_STEPS = ['checklist', 'transfer', 'review', 'done'] as const;

export interface StepperProps {
  /** 1-based. */
  current: number;
  /** The furthest step the user may open. */
  reachable: number;
  onSelect?: (step: number) => void;
}

/** The four steps. On a phone it is a progress bar with "Step 2 of 4". */
export function Stepper({ current, reachable, onSelect }: StepperProps) {
  const { t } = useYearEndTranslation();
  const name = WIZARD_STEPS[current - 1] ?? 'checklist';
  return (
    <nav aria-label={t('yearEnd:steps.label')}>
      <div className="flex flex-col gap-2 sm:hidden">
        <p className="text-sm font-medium text-text">
          {t('yearEnd:steps.progress', { current, total: WIZARD_STEPS.length, name: t(`yearEnd:steps.${name}`) })}
        </p>
        <div aria-hidden="true" className="grid grid-cols-4 gap-1">
          {WIZARD_STEPS.map((step, index) => (
            <span key={step} className={cn('h-1.5 rounded-full', index < current ? 'bg-primary' : 'bg-surface-muted')} />
          ))}
        </div>
      </div>
      <ol className="hidden items-center gap-2 sm:flex">
        {WIZARD_STEPS.map((step, index) => {
          const number = index + 1;
          const done = number < current;
          const active = number === current;
          return (
            <li key={step} className="flex min-w-0 flex-1 items-center gap-2">
              <button
                type="button"
                aria-current={active ? 'step' : undefined}
                disabled={!onSelect || number > reachable || active}
                onClick={() => onSelect?.(number)}
                className={cn(
                  'flex min-w-0 items-center gap-2 rounded-md px-1 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active ? 'font-semibold text-text' : 'text-text-muted enabled:hover:text-text',
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums',
                    done || active ? 'border-primary bg-primary text-primary-foreground' : 'border-border-strong bg-surface text-text-muted',
                  )}
                >
                  {done ? <Check className="h-4 w-4" /> : number}
                </span>
                <span className="truncate">{t(`yearEnd:steps.${step}`)}</span>
              </button>
              {number < WIZARD_STEPS.length ? <span aria-hidden="true" className="h-px flex-1 bg-border" /> : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
