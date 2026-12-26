import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { listMasters, mastersKeys } from '../../../shared/api/masters.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Combobox } from '../../../shared/ui/index.js';

export interface ItemOption {
  id: string;
  name: string;
  code: string | null;
  unit: string;
  /** Present when the item came from a search and the user may see prices. */
  saleRate?: string | null | undefined;
  purchaseRate?: string | null | undefined;
}

export interface ItemPickerProps {
  value: ItemOption | null;
  onChange: (item: ItemOption | null) => void;
  /** What the empty box says; left out, "Search items". */
  placeholder?: string;
  /** Goods hold stock; leave out to offer services too. */
  itemType?: 'goods' | 'service' | undefined;
  id?: string | undefined;
  className?: string | undefined;
  disabled?: boolean | undefined;
  'aria-label'?: string | undefined;
  'aria-invalid'?: boolean | undefined;
  'aria-describedby'?: string | undefined;
}

/** Searches the company's active items, goods and services, as the user types. */
export function ItemPicker({ placeholder, value, onChange, itemType, id, className, disabled, ...aria }: ItemPickerProps) {
  const { t } = useAppTranslation('common');
  const companyKey = useCompanyKey();
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search.trim(), 220);
  const query = { search: debounced || undefined, status: 'active' as const, ...(itemType ? { itemType } : {}), pageSize: 30, sort: 'name:asc' };
  const result = useQuery({
    queryKey: mastersKeys.list(companyKey, 'items', query),
    queryFn: () => listMasters('items', query),
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });
  const byId = useMemo(() => {
    const map = new Map<string, ItemOption>((result.data?.data ?? []).map((i) => [i.id, { id: i.id, name: i.name, code: i.code, unit: i.unit, saleRate: i.saleRate, purchaseRate: i.purchaseRate }]));
    if (value && !map.has(value.id)) map.set(value.id, value);
    return map;
  }, [result.data, value]);

  return (
    <Combobox
      options={[...byId.values()].map((i) => ({ value: i.id, label: i.name, hint: [i.code, i.unit].filter(Boolean).join(' · ') }))}
      value={value?.id ?? null}
      onValueChange={(next) => onChange(next ? (byId.get(next) ?? null) : null)}
      onSearchChange={setSearch}
      loading={result.isFetching && debounced !== search.trim()}
      placeholder={placeholder ?? t('record.searchItem')}
      emptyText={t('record.noMatch')}
      {...(id ? { id } : {})}
      {...(className ? { className } : {})}
      {...(disabled ? { disabled } : {})}
      {...(aria['aria-label'] ? { 'aria-label': aria['aria-label'] } : {})}
      {...(aria['aria-invalid'] ? { 'aria-invalid': aria['aria-invalid'] } : {})}
      {...(aria['aria-describedby'] ? { 'aria-describedby': aria['aria-describedby'] } : {})}
    />
  );
}
