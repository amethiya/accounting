import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { listMasters, mastersKeys } from '../../../shared/api/masters.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Combobox } from '../../../shared/ui/index.js';

export interface ReportPartyComboboxProps {
  /** The party id held in the URL, or `null` for none. */
  value: string | null;
  /** The name of that party when already known (read from the master), shown while the list loads. */
  valueName?: string | undefined;
  onChange: (partyId: string | null) => void;
  id?: string | undefined;
  className?: string | undefined;
  'aria-label'?: string | undefined;
}

const SEARCH_DELAY_MS = 220;
const RESULT_LIMIT = 30;

/**
 * Searches the company's active parties of every type on the server as the user types (`GET /masters/parties?status=active&search=`),
 * over the shared `Combobox`. The hint shows the party type and GSTIN so two parties of one name can be told apart.
 */
export function ReportPartyCombobox({ value, valueName, onChange, id, className, ...aria }: ReportPartyComboboxProps) {
  const { t } = useAppTranslation('reports');
  const companyKey = useCompanyKey();
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search.trim(), SEARCH_DELAY_MS);
  const query = { search: debounced || undefined, status: 'active' as const, pageSize: RESULT_LIMIT, sort: 'name:asc' };
  const result = useQuery({
    queryKey: mastersKeys.list(companyKey, 'parties', query),
    queryFn: () => listMasters('parties', query),
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });

  const options = useMemo(() => {
    const list = (result.data?.data ?? []).map((p) => ({
      value: p.id,
      label: p.name,
      hint: [t(`partyStatement.type.${p.partyType}`), p.gstin].filter(Boolean).join(' · '),
    }));
    if (value && !list.some((o) => o.value === value)) list.unshift({ value, label: valueName ?? '', hint: '' });
    return list;
  }, [result.data, value, valueName, t]);

  return (
    <Combobox
      options={options}
      value={value}
      onValueChange={onChange}
      onSearchChange={setSearch}
      loading={result.isFetching && debounced !== search.trim()}
      emptyText={t('partyStatement.picker.empty')}
      placeholder={t('partyStatement.picker.placeholder')}
      {...(id ? { id } : {})}
      {...(className ? { className } : {})}
      clearable
      {...(aria['aria-label'] ? { 'aria-label': aria['aria-label'] } : {})}
    />
  );
}
