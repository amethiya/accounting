import { useId } from 'react';

import { useMasterDetail } from '../../../entities/master/index.js';
import { PurchaseSupplierCombobox } from '../../../entities/purchase-document/index.js';
import { SalesCustomerCombobox } from '../../../entities/sales-document/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Label, SegmentedControl, Select } from '../../../shared/ui/index.js';

const ALL = 'all';

export interface RegisterPartyFilterProps {
  role: 'customer' | 'supplier';
  /** The party id held in the URL, or `null` for every party. */
  value: string | null;
  onChange: (partyId: string | null) => void;
}

/**
 * A customer or supplier filter over the shared server-searching comboboxes. The id is kept in the URL; the
 * name for a link that arrives with an id is read from the party master (never typed in by hand).
 */
export function RegisterPartyFilter({ role, value, onChange }: RegisterPartyFilterProps) {
  const { t } = useAppTranslation('reports');
  const id = useId();
  const detail = useMasterDetail('parties', value);
  const option = value
    ? {
        id: value,
        name: detail.data?.name ?? '',
        gstin: detail.data?.gstin ?? null,
        stateCode: detail.data?.stateCode ?? '',
        creditDays: detail.data?.creditDays ?? null,
      }
    : null;
  const label = role === 'customer' ? t('registers.filter.customer') : t('registers.filter.supplier');

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      {role === 'customer' ? (
        <SalesCustomerCombobox
          id={id}
          value={option}
          onChange={(c) => onChange(c?.id ?? null)}
          clearable
          placeholder={t('registers.filter.allCustomers')}
          aria-label={label}
          className="w-full min-w-[12rem] sm:w-64"
        />
      ) : (
        <PurchaseSupplierCombobox
          id={id}
          value={option}
          onChange={(s) => onChange(s?.id ?? null)}
          clearable
          placeholder={t('registers.filter.allSuppliers')}
          aria-label={label}
          className="w-full min-w-[12rem] sm:w-64"
        />
      )}
    </div>
  );
}

export interface RegisterChoiceFilterProps {
  label: string;
  /** The URL value, or `null` for "All". */
  value: string | null;
  allLabel: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string | null) => void;
}

/** A one-of filter (kind, outcome, payment mode, category) with an "All" choice that clears it from the URL. */
export function RegisterChoiceFilter({ label, value, allLabel, options, onChange }: RegisterChoiceFilterProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Select
        id={id}
        aria-label={label}
        options={[{ value: ALL, label: allLabel }, ...options]}
        value={value ?? ALL}
        onValueChange={(v) => onChange(v === ALL ? null : v)}
        className="h-9 w-44 text-sm"
      />
    </div>
  );
}

export interface RegisterGroupByProps {
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
}

/** The "Group by" segmented control (None, Month, Customer/Supplier/Category). */
export function RegisterGroupBy({ value, options, onChange }: RegisterGroupByProps) {
  const { t } = useAppTranslation('reports');
  return (
    <div className="flex flex-col gap-1">
      <Label>{t('registers.filter.groupBy')}</Label>
      <SegmentedControl aria-label={t('registers.filter.groupBy')} options={[...options]} value={value} onValueChange={onChange} />
    </div>
  );
}
