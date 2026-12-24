import type { TaxRateResponse } from '@books/shared';

import type { MastersT } from '../../../shared/i18n/index.js';
import { formatPercent } from '../../../shared/lib/money.js';

export function buildTaxRateIndex(taxRates: readonly TaxRateResponse[]): Map<string, TaxRateResponse> {
  return new Map(taxRates.map((t) => [t.id, t] as const));
}

/**
 * `"18%"` resolved from a stored `taxRateId`, or `"—"` when the id is
 * `null` or unresolvable — it never throws (T-0311 WP-E2: "An unresolvable
 * id renders '—', with a `title` holding the raw id"). Used by Items' "GST
 * rate" column and HSN's "Default GST rate" column.
 */
export function resolveTaxRateLabel(taxRateId: string | null, byId: ReadonlyMap<string, TaxRateResponse>): string {
  if (!taxRateId) {
    return '—';
  }
  const rate = byId.get(taxRateId);
  return rate ? formatPercent(rate.rate) : '—';
}

/** Options for the taxRateId `Select` — active rates only, labelled with the rate's own `name` (seed data already reads "GST 18%", T-0301). */
export function activeTaxRateOptions(taxRates: readonly TaxRateResponse[]): { value: string; label: string }[] {
  return taxRates.filter((t) => t.status === 'active').map((t) => ({ value: t.id, label: t.name }));
}

/**
 * Same as `activeTaxRateOptions`, plus the currently-selected rate even when
 * it has since gone inactive — mirrors D7's rule for `stateCode`: a stored
 * value outside the "current" options still displays and stays selected,
 * here labelled e.g. "GST 5% (inactive)" rather than silently dropped.
 */
export function taxRateOptionsWithCurrent(
  taxRates: readonly TaxRateResponse[],
  currentTaxRateId: string | null,
  t: MastersT,
): { value: string; label: string }[] {
  const active = activeTaxRateOptions(taxRates);
  if (!currentTaxRateId || active.some((o) => o.value === currentTaxRateId)) {
    return active;
  }
  const current = taxRates.find((t) => t.id === currentTaxRateId);
  if (!current) {
    return active;
  }
  return [...active, { value: current.id, label: t('masters:taxRate.option.inactive', { name: current.name }) }];
}
