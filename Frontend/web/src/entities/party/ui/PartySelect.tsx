import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { listMasters, mastersKeys } from '../../../shared/api/masters.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Combobox } from '../../../shared/ui/index.js';

export interface PartyOption {
  id: string;
  name: string;
}

export interface PartySelectProps {
  value: PartyOption | null;
  onChange: (party: PartyOption | null) => void;
  /** Limits the list to customers or suppliers; a party that is both appears in either. */
  type?: 'customer' | 'supplier' | undefined;
  id?: string | undefined;
  disabled?: boolean | undefined;
  'aria-label'?: string | undefined;
  'aria-invalid'?: boolean | undefined;
  'aria-describedby'?: string | undefined;
}

/** Searches the company's active customers and suppliers on the server as the user types. */
export function PartySelect({ value, onChange, type, id, disabled, ...aria }: PartySelectProps) {
  const { t } = useAppTranslation('common');
  const companyKey = useCompanyKey();
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search.trim(), 220);
  const query = { search: debounced || undefined, status: 'active' as const, ...(type ? { type } : {}), pageSize: 30, sort: 'name:asc' };
  const result = useQuery({
    queryKey: mastersKeys.list(companyKey, 'parties', query),
    queryFn: () => listMasters('parties', query),
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });
  const options = useMemo(() => {
    const map = new Map((result.data?.data ?? []).map((p) => [p.id, p.name]));
    if (value && !map.has(value.id)) map.set(value.id, value.name);
    return [...map].map(([v, label]) => ({ value: v, label }));
  }, [result.data, value]);

  return (
    <Combobox
      options={options}
      value={value?.id ?? null}
      onValueChange={(next) => {
        const picked = options.find((o) => o.value === next);
        onChange(picked ? { id: picked.value, name: picked.label } : null);
      }}
      onSearchChange={setSearch}
      loading={result.isFetching && debounced !== search.trim()}
      placeholder={t('record.searchParty')}
      emptyText={t('record.noMatch')}
      clearable
      {...(id ? { id } : {})}
      {...(disabled ? { disabled } : {})}
      {...(aria['aria-label'] ? { 'aria-label': aria['aria-label'] } : {})}
      {...(aria['aria-invalid'] ? { 'aria-invalid': aria['aria-invalid'] } : {})}
      {...(aria['aria-describedby'] ? { 'aria-describedby': aria['aria-describedby'] } : {})}
    />
  );
}
