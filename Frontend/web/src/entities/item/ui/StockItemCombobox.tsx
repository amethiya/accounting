import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { listMasters, mastersKeys } from '../../../shared/api/masters.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { useInventoryTranslation } from '../../../shared/i18n/index.js';
import { Combobox } from '../../../shared/ui/index.js';

/** What a picked stock item carries (the unit and code travel with the id, so the grid needs no second lookup). */
export interface StockItemOption {
  id: string;
  name: string;
  code: string | null;
  unit: string;
}

export interface StockItemComboboxProps {
  value: StockItemOption | null;
  onChange: (item: StockItemOption | null) => void;
  id?: string | undefined;
  className?: string | undefined;
  inputClassName?: string | undefined;
  placeholder?: string | undefined;
  disabled?: boolean | undefined;
  /** Keyboard-first entry: Enter or Tab picks the first match. */
  autoSelect?: boolean | undefined;
  openOnFocus?: boolean | undefined;
  /** Search this client's items instead of the acting company's (the review screen's reviewer editors, T-1102 D6). */
  companyId?: string | undefined;
  'aria-label'?: string | undefined;
  'aria-invalid'?: boolean | undefined;
  'aria-describedby'?: string | undefined;
}

const SEARCH_DELAY_MS = 220;
const RESULT_LIMIT = 30;

/**
 * Searches the company's active goods items on the server as the user types
 * (`GET /masters/items?itemType=goods&status=active&search=`), over the shared `Combobox`. Only
 * goods can hold stock, so services never appear. Debounced; results are cached per company.
 */
export function StockItemCombobox({ value, onChange, id, className, inputClassName, placeholder, disabled, autoSelect, openOnFocus, companyId, ...aria }: StockItemComboboxProps) {
  const { t } = useInventoryTranslation();
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search.trim(), SEARCH_DELAY_MS);
  const query = { search: debounced || undefined, status: 'active' as const, itemType: 'goods' as const, pageSize: RESULT_LIMIT, sort: 'name:asc' };
  const result = useQuery({
    queryKey: mastersKeys.list(companyKey, 'items', query),
    queryFn: () => listMasters('items', query, companyId),
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });

  const { options, byId } = useMemo(() => {
    const map = new Map<string, StockItemOption>();
    for (const item of result.data?.data ?? []) map.set(item.id, { id: item.id, name: item.name, code: item.code, unit: item.unit });
    // The picked item stays selectable-looking even when the current results do not list it.
    if (value && !map.has(value.id)) map.set(value.id, value);
    const list = [...map.values()].map((i) => ({ value: i.id, label: i.name, hint: [i.code, i.unit].filter(Boolean).join(' · ') }));
    return { options: list, byId: map };
  }, [result.data, value]);

  return (
    <Combobox
      options={options}
      value={value?.id ?? null}
      onValueChange={(next) => onChange(next ? (byId.get(next) ?? null) : null)}
      onSearchChange={setSearch}
      loading={result.isFetching && debounced !== search.trim()}
      emptyText={t('inventory:docs.itemPicker.empty')}
      placeholder={placeholder ?? t('inventory:docs.itemPicker.placeholder')}
      {...(id ? { id } : {})}
      {...(className ? { className } : {})}
      {...(inputClassName ? { inputClassName } : {})}
      {...(disabled !== undefined ? { disabled } : {})}
      {...(autoSelect !== undefined ? { autoSelect } : {})}
      {...(openOnFocus !== undefined ? { openOnFocus } : {})}
      {...(aria['aria-label'] ? { 'aria-label': aria['aria-label'] } : {})}
      {...(aria['aria-invalid'] ? { 'aria-invalid': aria['aria-invalid'] } : {})}
      {...(aria['aria-describedby'] ? { 'aria-describedby': aria['aria-describedby'] } : {})}
    />
  );
}
