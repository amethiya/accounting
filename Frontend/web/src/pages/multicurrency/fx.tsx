import type { FxState } from '@books/shared';

import { getFxRateOn } from '../../shared/api/multicurrency.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useFxTranslation } from '../../shared/i18n/index.js';
import { formatDate, isIsoDate } from '../../shared/lib/dates.js';
import { compareMoney, formatMoney } from '../../shared/lib/money.js';
import { Button, StatusChip } from '../../shared/ui/index.js';

const TONE = { open: 'warning', part: 'info', paid: 'success', undone: 'neutral' } as const;
export function StateChip({ state }: { state: FxState }) {
  const { t } = useFxTranslation();
  return <StatusChip tone={TONE[state]}>{t(`multicurrency:state.${state}`)}</StatusChip>;
}

/** Above zero is a gain. The sign is written out, so colour is never the only sign of a loss. */
export function Gain({ amount }: { amount: string }) {
  const side = compareMoney(amount, '0');
  const text = side > 0 ? `+${formatMoney(amount)}` : formatMoney(amount);
  return <span className={side < 0 ? 'num text-danger-text' : side > 0 ? 'num text-success-text' : 'num'}>{text}</span>;
}

/** Offers the latest saved rate for the day, so nobody has to look it up twice. */
export function SavedRate({ currency, date, value, onUse }: { currency: string; date: string; value: string; onUse: (rate: string) => void }) {
  const { t } = useFxTranslation();
  const known = isIsoDate(date) && currency !== '';
  const { data } = useModuleQuery(['multicurrency', 'rate-on', currency, date], (signal) => getFxRateOn(currency, date, signal), known);
  if (!known || !data) return null;
  if (data.rate === null || data.onDate === null) return <p className="text-sm text-text-muted">{t('multicurrency:form.noRate')}</p>;
  const { rate, onDate } = data;
  if (rate === value) return null;
  return (
    <div>
      <Button type="button" size="sm" variant="secondary" onClick={() => onUse(rate)}>
        {t('multicurrency:form.saved', { rate, date: formatDate(onDate) })}
      </Button>
    </div>
  );
}
