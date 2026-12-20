import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { listMasters, mastersKeys } from '../../../shared/api/masters.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { stateName, useExpensesTranslation } from '../../../shared/i18n/index.js';
import { Combobox } from '../../../shared/ui/index.js';
import type { ExpensePartyOption } from '../model/form.js';

/** What the vendor combobox holds: a Masters party, a typed vendor name, or nothing. */
export interface ExpenseVendorValue {
  party: ExpensePartyOption | null;
  /** A typed vendor name (only when no party is picked). */
  typedName: string;
}

export interface ExpensePartyComboboxProps {
  value: ExpenseVendorValue;
  onChange: (value: ExpenseVendorValue) => void;
  /** Offer "Use '<typed text>' as vendor name" (paid expenses): the vendor need not be a party. */
  allowTyped?: boolean | undefined;
  id?: string | undefined;
  className?: string | undefined;
  placeholder?: string | undefined;
  clearable?: boolean | undefined;
  disabled?: boolean | undefined;
  autoSelect?: boolean | undefined;
  /** Search this client's suppliers (the review screen's reviewer editor). Never typed in. */
  companyId?: string | undefined;
  'aria-label'?: string | undefined;
  'aria-invalid'?: boolean | undefined;
  'aria-describedby'?: string | undefined;
}

const SEARCH_DELAY_MS = 220;
const RESULT_LIMIT = 30;
const TYPED_VALUE = '__typed__';
const USE_VALUE = '__use__';

/**
 * Searches the company's active suppliers on the server as the user types (`GET /masters/parties?type=supplier&status=active&search=`;
 * a "both" party is a supplier too), over the shared `Combobox`. The hint shows the GSTIN (or "Unregistered") and the state.
 * With `allowTyped` the list also offers the typed text as a vendor name, for a vendor who is not in Masters (T-1511 D4).
 */
export function ExpensePartyCombobox({ value, onChange, allowTyped, id, className, placeholder, clearable, disabled, autoSelect, companyId, ...aria }: ExpensePartyComboboxProps) {
  const { t } = useExpensesTranslation();
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search.trim(), SEARCH_DELAY_MS);
  const query = {
    search: debounced || undefined,
    status: 'active' as const,
    type: 'supplier' as const,
    pageSize: RESULT_LIMIT,
    sort: 'name:asc',
  };
  const result = useQuery({
    queryKey: mastersKeys.list(companyKey, 'parties', query),
    queryFn: () => listMasters('parties', query, companyId),
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });

  const typed = value.typedName.trim();
  const { options, byId } = useMemo(() => {
    const map = new Map<string, ExpensePartyOption>();
    for (const p of result.data?.data ?? [])
      map.set(p.id, {
        id: p.id,
        name: p.name,
        gstin: p.gstin,
        stateCode: p.stateCode,
        creditDays: p.creditDays,
      });
    if (value.party && !map.has(value.party.id)) map.set(value.party.id, value.party);
    const list = [...map.values()].map((c) => ({
      value: c.id,
      label: c.name,
      hint: [c.gstin ?? t('expenses:vendor.unregistered'), stateName(t, c.stateCode)].filter(Boolean).join(' · '),
    }));
    const extra = [];
    const text = search.trim();
    if (allowTyped && text && !list.some((o) => o.label.toLowerCase() === text.toLowerCase())) {
      extra.push({
        value: USE_VALUE,
        label: t('expenses:vendor.useTyped', { name: text }),
        hint: t('expenses:vendor.notInMasters'),
      });
    }
    if (allowTyped && typed)
      extra.push({
        value: TYPED_VALUE,
        label: typed,
        hint: t('expenses:vendor.typedHint'),
      });
    return { options: [...extra, ...list], byId: map };
  }, [result.data, value.party, t, allowTyped, search, typed]);

  const selected = value.party ? value.party.id : typed ? TYPED_VALUE : null;

  return (
    <Combobox
      options={options}
      value={selected}
      onValueChange={(next) => {
        if (next === null) onChange({ party: null, typedName: '' });
        else if (next === USE_VALUE) onChange({ party: null, typedName: search.trim() });
        else if (next === TYPED_VALUE) onChange(value);
        else onChange({ party: byId.get(next) ?? null, typedName: '' });
      }}
      onSearchChange={setSearch}
      loading={result.isFetching && debounced !== search.trim()}
      emptyText={t('expenses:vendorPicker.empty')}
      placeholder={placeholder ?? t('expenses:vendorPicker.placeholder')}
      {...(id ? { id } : {})}
      {...(className ? { className } : {})}
      {...(clearable !== undefined ? { clearable } : {})}
      {...(disabled !== undefined ? { disabled } : {})}
      {...(autoSelect !== undefined ? { autoSelect } : {})}
      {...(aria['aria-label'] ? { 'aria-label': aria['aria-label'] } : {})}
      {...(aria['aria-invalid'] ? { 'aria-invalid': aria['aria-invalid'] } : {})}
      {...(aria['aria-describedby'] ? { 'aria-describedby': aria['aria-describedby'] } : {})}
    />
  );
}
