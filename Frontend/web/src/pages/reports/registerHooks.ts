import { useMemo } from 'react';

import { useReportUrl } from './useReportUrl.js';
import { useMasterDetail } from '../../entities/master/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { monthKeyLabel } from '../../widgets/register-table/index.js';
import type { TaxColumnLabels } from '../../widgets/register-table/index.js';

/** The class of a voided document's row: muted and struck through, so it reads as left out of the totals. */
export const VOIDED_ROW = 'text-text-muted [&_td]:line-through [&_td]:decoration-1';

/** A group header label: a month key shows as "Apr 2026", any other key keeps the server's label. */
export function useGroupLabel(groupBy: string) {
  const { i18n } = useAppTranslation('reports');
  return (label: string) => (groupBy === 'month' ? monthKeyLabel(label, i18n.language) : label);
}

/** The filters every register keeps in the URL, as typed helpers over `useReportUrl`. */
export function useRegisterUrl() {
  const url = useReportUrl();
  const choice = (name: string) => url.params.get(name);
  const setChoice = (name: string, value: string | null) =>
    url.update((next) => {
      if (value === null || value === '') next.delete(name);
      else next.set(name, value);
    });
  const oneOf = <T extends string>(name: string, allowed: readonly T[]): T | null => {
    const raw = url.params.get(name);
    return raw !== null && (allowed as readonly string[]).includes(raw) ? (raw as T) : null;
  };
  const onPageChange = (p: number) => url.update((next) => (p <= 1 ? next.delete('page') : next.set('page', String(p))), false);
  const onPageSizeChange = (size: number) => url.update((next) => next.set('pageSize', String(size)));
  return { ...url, choice, setChoice, oneOf, onPageChange, onPageSizeChange };
}

/** The name of the party filtered on, for the export dialog's summary line; `undefined` while loading or for "all". */
export function usePartyName(partyId: string | null): string | undefined {
  const detail = useMasterDetail('parties', partyId);
  return partyId ? detail.data?.name : undefined;
}

/** The tax column labels of a register; `purchase` adds RCM and ITC (T-1723 D2). Memoised so a column list built from it stays stable. */
export function useTaxLabels(purchase = false): TaxColumnLabels {
  const { t } = useAppTranslation('reports');
  return useMemo(
    () => ({
      taxable: t('registers.col.taxable'),
      cgst: t('registers.col.cgst'),
      sgst: t('registers.col.sgst'),
      igst: t('registers.col.igst'),
      cess: t('registers.col.cess'),
      ...(purchase ? { rcmTax: t('registers.col.rcm'), itc: t('registers.col.itc') } : {}),
    }),
    [t, purchase],
  );
}
