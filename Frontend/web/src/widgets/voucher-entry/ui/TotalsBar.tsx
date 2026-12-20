import { Check } from 'lucide-react';
import type { ReactNode } from 'react';

import { enumLabel, useAccountingTranslation } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { FormActions, Kbd, StatusChip, cn } from '../../../shared/ui/index.js';
import type { EntryTotals } from '../model/entryForm.js';

export interface TotalsBarProps {
  totals: EntryTotals;
  /** True once any amount has been typed: an empty entry is not "balanced", it is just empty. */
  started: boolean;
  /** The secondary action on the left of the action bar (Cancel). */
  cancel: ReactNode;
  /** The save and post buttons on the right. */
  actions: ReactNode;
}

/**
 * The balance strip and the action bar, pinned together to the bottom of the form (T-4013 D3): Total
 * debit, Total credit and the difference, exact to the paisa. The difference never moves: it only
 * changes colour (danger while it differs, success with a "Balanced" chip once it is zero), so the
 * eye does not chase it while typing. Key hints sit beside Cancel on wide screens.
 */
export function TotalsBar({ totals, started, cancel, actions }: TotalsBarProps) {
  const { t } = useAccountingTranslation();
  const out = started && !totals.balanced;
  const tone = out ? 'text-danger' : started ? 'text-success' : 'text-text-muted';
  return (
    <div className="sticky bottom-0 z-10 -mx-4 overflow-hidden border-t border-border bg-surface shadow-md sm:mx-0 sm:rounded-lg sm:border">
      <dl className="grid grid-cols-3 gap-4 bg-surface-muted px-4 py-3 text-sm sm:px-6 md:flex md:gap-10">
        <div className="flex flex-col">
          <dt className="text-xs font-medium uppercase tracking-wide text-text-muted">
            {t('accounting:entry.totals.debit', { side: enumLabel(t, 'drCr', 'dr') })}
          </dt>
          <dd className="text-lg font-semibold tabular-nums text-text" data-testid="total-debit">
            {formatMoney(totals.debit)}
          </dd>
        </div>
        <div className="flex flex-col">
          <dt className="text-xs font-medium uppercase tracking-wide text-text-muted">
            {t('accounting:entry.totals.credit', { side: enumLabel(t, 'drCr', 'cr') })}
          </dt>
          <dd className="text-lg font-semibold tabular-nums text-text" data-testid="total-credit">
            {formatMoney(totals.credit)}
          </dd>
        </div>
        <div className="flex flex-col" aria-live="polite" aria-atomic="true">
          <dt className="text-xs font-medium uppercase tracking-wide text-text-muted">{t('accounting:entry.totals.difference')}</dt>
          <dd className={cn('flex flex-wrap items-center gap-x-2 text-lg font-semibold tabular-nums transition-colors duration-fast', tone)} data-testid="total-difference">
            <span>{formatMoney(totals.difference)}</span>
            {started && totals.balanced ? (
              <StatusChip tone="success" dot={false}>
                <Check aria-hidden="true" className="h-3.5 w-3.5" />
                {t('accounting:entry.totals.balancedChip')}
              </StatusChip>
            ) : out ? (
              <span className="text-xs font-normal">
                {totals.higher === 'debit' ? t('accounting:entry.totals.debitHigher') : t('accounting:entry.totals.creditHigher')}
              </span>
            ) : null}
          </dd>
        </div>
      </dl>
      <FormActions
        sticky={false}
        className="sm:px-6"
        start={
          <>
            {cancel}
            <span className="hidden items-center gap-3 text-xs text-text-muted lg:flex" aria-hidden="true">
              <span className="flex items-center gap-1">
                <Kbd>Ctrl</Kbd>
                <Kbd>S</Kbd>
                {t('accounting:entry.footer.saveDraft')}
              </span>
              <span className="flex items-center gap-1">
                <Kbd>Ctrl</Kbd>
                <Kbd>Enter</Kbd>
                {t('accounting:entry.footer.post')}
              </span>
              <span className="flex items-center gap-1">
                <Kbd>?</Kbd>
                {t('accounting:entry.footer.help')}
              </span>
            </span>
          </>
        }
        end={actions}
      />
    </div>
  );
}
