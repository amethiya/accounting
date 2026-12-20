import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { listMasters, mastersKeys } from '../../../shared/api/masters.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { Combobox } from '../../../shared/ui/index.js';
import type { PurchaseItemOption } from '../model/form.js';

export interface PurchaseItemComboboxProps {
  value: PurchaseItemOption | null;
  onChange: (item: PurchaseItemOption | null) => void;
  id?: string | undefined;
  inputClassName?: string | undefined;
  disabled?: boolean | undefined;
  autoSelect?: boolean | undefined;
  openOnFocus?: boolean | undefined;
  companyId?: string | undefined;
  'aria-label'?: string | undefined;
  'aria-invalid'?: boolean | undefined;
}

const SEARCH_DELAY_MS = 220;
const RESULT_LIMIT = 30;

/**
 * Searches the company's active items, goods and services, on the server as the user types
 * (`GET /masters/items?status=active&search=`). A picked item carries its unit, HSN/SAC, GST rate and, when the
 * caller may see cost rates (`ratesVisible.cost`), its purchase rate, so the line fills itself without a second lookup.
 */
export function PurchaseItemCombobox({ value, onChange, id, inputClassName, disabled, autoSelect, openOnFocus, companyId, ...aria }: PurchaseItemComboboxProps) {
  const { t } = usePurchaseTranslation();
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search.trim(), SEARCH_DELAY_MS);
  const query = { search: debounced || undefined, status: 'active' as const, pageSize: RESULT_LIMIT, sort: 'name:asc' };
  const result = useQuery({
    queryKey: mastersKeys.list(companyKey, 'items', query),
    queryFn: () => listMasters('items', query, companyId),
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });

  const { options, byId } = useMemo(() => {
    const map = new Map<string, PurchaseItemOption>();
    for (const i of result.data?.data ?? []) {
      map.set(i.id, {
        id: i.id,
        name: i.name,
        code: i.code,
        unit: i.unit,
        itemType: i.itemType,
        hsnCode: i.hsnCode,
        taxRateId: i.taxRateId,
        purchaseRate: i.ratesVisible.cost ? i.purchaseRate : null,
      });
    }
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
      emptyText={t('purchase:itemPicker.empty')}
      placeholder={t('purchase:itemPicker.placeholder')}
      {...(id ? { id } : {})}
      {...(inputClassName ? { inputClassName } : {})}
      {...(disabled !== undefined ? { disabled } : {})}
      {...(autoSelect !== undefined ? { autoSelect } : {})}
      {...(openOnFocus !== undefined ? { openOnFocus } : {})}
      {...(aria['aria-label'] ? { 'aria-label': aria['aria-label'] } : {})}
      {...(aria['aria-invalid'] ? { 'aria-invalid': aria['aria-invalid'] } : {})}
    />
  );
}
