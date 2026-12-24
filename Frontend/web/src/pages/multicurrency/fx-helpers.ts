import { FX_CURRENCIES } from '@books/shared';
import { useState } from 'react';

import { useFxTranslation } from '../../shared/i18n/index.js';
import { isIsoDate, todayIso } from '../../shared/lib/dates.js';

/** An amount in its own currency, e.g. `USD 1,000.00`. */
export const fxMoney = (currency: string, amount: string): string => `${currency} ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(amount))}`;

/** `USD, US Dollar` in the reader's language. */
export function useCurrencyOptions() {
  const { i18n } = useFxTranslation();
  const names = new Intl.DisplayNames([i18n.language], { type: 'currency' });
  return FX_CURRENCIES.map((c) => ({ value: c as string, label: `${c}, ${names.of(c) ?? c}` }));
}

export interface Range {
  from: string;
  to: string;
}
/** From the start of this month to today. */
export function useDateRange() {
  const [range, setRange] = useState<Range>(() => ({ from: `${todayIso().slice(0, 8)}01`, to: todayIso() }));
  return { range, setRange, valid: isIsoDate(range.from) && isIsoDate(range.to) && range.from <= range.to };
}
