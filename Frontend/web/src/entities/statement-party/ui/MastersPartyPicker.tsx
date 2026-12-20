import type { PartyResponse } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { listMasters, mastersKeys } from '../../../shared/api/masters.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { enumLabel, useStatementTranslation } from '../../../shared/i18n/index.js';
import type { StatementT } from '../../../shared/i18n/index.js';
import { Combobox } from '../../../shared/ui/index.js';
import type { ComboboxOption } from '../../../shared/ui/index.js';

export interface MastersPartyRef {
  id: string;
  name: string;
  partyType: 'customer' | 'supplier' | 'both';
}

export interface MastersPartyPickerProps {
  value: MastersPartyRef | null;
  onChange: (party: MastersPartyRef | null) => void;
  /** Exact-name matches from the statement party's `mastersMatches`: listed first and marked. */
  exactMatches?: readonly MastersPartyRef[];
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  'aria-required'?: boolean;
}

const SEARCH_DEBOUNCE_MS = 250;

function label(t: StatementT, party: MastersPartyRef, exact: boolean): string {
  return t('statement:parties.mastersPicker.option', {
    name: party.name,
    type: enumLabel(t, 'partyType', party.partyType),
    ...(exact ? { context: 'exact' } : {}),
  });
}

/** Async picker over active Masters parties (`GET /masters/parties?search=&status=active`). Needs `masters.view` — callers gate it. */
export function MastersPartyPicker({ value, onChange, exactMatches = [], ...rest }: MastersPartyPickerProps) {
  const { t } = useStatementTranslation();
  const companyKey = useCompanyKey();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const query = { status: 'active' as const, pageSize: 20, ...(search ? { search } : {}) };
  const results = useQuery({
    queryKey: mastersKeys.list(companyKey, 'parties', query),
    queryFn: () => listMasters('parties', query),
  });

  const { options, byId } = useMemo(() => {
    const map = new Map<string, MastersPartyRef>();
    const list: ComboboxOption[] = [];
    for (const match of exactMatches) {
      map.set(match.id, match);
      list.push({ value: match.id, label: label(t, match, true) });
    }
    for (const party of (results.data?.data ?? []) as PartyResponse[]) {
      if (map.has(party.id)) continue;
      const ref: MastersPartyRef = { id: party.id, name: party.name, partyType: party.partyType };
      map.set(party.id, ref);
      list.push({ value: party.id, label: label(t, ref, false) });
    }
    if (value && !map.has(value.id)) {
      map.set(value.id, value);
      list.push({ value: value.id, label: label(t, value, false) });
    }
    return { options: list, byId: map };
  }, [exactMatches, results.data, value, t]);

  return (
    <Combobox
      options={options}
      value={value?.id ?? null}
      onValueChange={(next) => onChange(next ? (byId.get(next) ?? null) : null)}
      onSearchChange={setSearchInput}
      loading={results.isLoading}
      emptyText={t('statement:parties.mastersPicker.empty')}
      placeholder={t('statement:parties.mastersPicker.placeholder')}
      clearable
      {...rest}
    />
  );
}
