import type { StatementPartyResponse } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { listStatementParties, statementKeys } from '../../../shared/api/statement.js';
import type { StatementPartiesQuery } from '../../../shared/api/statement.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useStatementTranslation } from '../../../shared/i18n/index.js';
import { Combobox } from '../../../shared/ui/index.js';
import type { ComboboxOption } from '../../../shared/ui/index.js';

/** What the user picked: an existing party, "Unidentified" (filter use), or a party to create on confirm. */
export type PartyChoice =
  | { kind: 'existing'; id: string; name: string }
  | { kind: 'none' }
  | { kind: 'create'; name: string };

export interface StatementPartyComboboxProps {
  value: PartyChoice | null;
  onChange: (choice: PartyChoice | null) => void;
  /** `filter`: options carry their unassigned count and "Unidentified" is always offered first. */
  variant?: 'filter' | 'pick';
  /** Limit the search to parties that still have unassigned rows. */
  hasUnassigned?: boolean;
  /** Never offer this party (e.g. the merge source). */
  excludeId?: string | undefined;
  /** Offer a "Create party '…'" option when the typed text matches nothing. */
  allowCreate?: boolean;
  /** Count shown beside "Unidentified" (from the summary). */
  unidentifiedCount?: number | undefined;
  placeholder?: string;
  clearable?: boolean;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  'aria-required'?: boolean;
}

const NONE_VALUE = 'none';
const CREATE_PREFIX = 'create:';
const SEARCH_DEBOUNCE_MS = 250;

function choiceToValue(choice: PartyChoice | null): string | null {
  if (!choice) return null;
  if (choice.kind === 'none') return NONE_VALUE;
  if (choice.kind === 'create') return `${CREATE_PREFIX}${choice.name}`;
  return choice.id;
}

/**
 * Async, server-searched combobox over the statement-party register
 * (`GET /statement/parties?search=`). One component serves the filter bar
 * (with the "Unidentified" entry and per-party unassigned counts), the assign
 * dialog (with "Create party '…'") and the merge target picker.
 */
export function StatementPartyCombobox({
  value,
  onChange,
  variant = 'pick',
  hasUnassigned,
  excludeId,
  allowCreate = false,
  unidentifiedCount,
  placeholder,
  clearable = true,
  ...rest
}: StatementPartyComboboxProps) {
  const { t } = useStatementTranslation();
  const companyKey = useCompanyKey();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const query: StatementPartiesQuery = {
    pageSize: 20,
    ...(search ? { search } : {}),
    ...(hasUnassigned !== undefined ? { hasUnassigned } : {}),
  };
  const parties = useQuery({
    queryKey: statementKeys.parties(companyKey, query),
    queryFn: () => listStatementParties(query),
  });

  const found: StatementPartyResponse[] = useMemo(
    () => (parties.data?.data ?? []).filter((party) => party.id !== excludeId),
    [parties.data, excludeId],
  );

  const options = useMemo(() => {
    const result: ComboboxOption[] = [];
    if (variant === 'filter') {
      result.push({
        value: NONE_VALUE,
        label:
          unidentifiedCount === undefined
            ? t('statement:parties.combobox.unidentified')
            : t('statement:parties.combobox.unidentifiedCount', { n: unidentifiedCount }),
      });
    }
    for (const party of found) {
      result.push({
        value: party.id,
        label:
          variant === 'filter'
            ? t('statement:parties.combobox.partyCount', { name: party.name, n: party.unassignedCount })
            : party.name,
      });
    }
    const typed = searchInput.trim();
    if (allowCreate && typed.length >= 2 && !found.some((party) => party.name.toLowerCase() === typed.toLowerCase())) {
      result.push({ value: `${CREATE_PREFIX}${typed}`, label: t('statement:parties.combobox.create', { name: typed }) });
    }
    // Keep the current selection renderable when the search has moved on and no longer lists it.
    const selectedValue = choiceToValue(value);
    if (value && selectedValue && !result.some((option) => option.value === selectedValue)) {
      if (value.kind === 'existing') result.push({ value: value.id, label: value.name });
      if (value.kind === 'create') result.push({ value: selectedValue, label: t('statement:parties.combobox.create', { name: value.name }) });
    }
    return result;
  }, [variant, unidentifiedCount, found, searchInput, allowCreate, value, t]);

  function handleValueChange(next: string | null) {
    if (next === null) {
      onChange(null);
    } else if (next === NONE_VALUE) {
      onChange({ kind: 'none' });
    } else if (next.startsWith(CREATE_PREFIX)) {
      onChange({ kind: 'create', name: next.slice(CREATE_PREFIX.length) });
    } else {
      const party = found.find((candidate) => candidate.id === next);
      if (party) onChange({ kind: 'existing', id: party.id, name: party.name });
    }
  }

  return (
    <Combobox
      options={options}
      value={choiceToValue(value)}
      onValueChange={handleValueChange}
      onSearchChange={setSearchInput}
      loading={parties.isLoading}
      emptyText={t('statement:parties.combobox.empty')}
      placeholder={placeholder ?? t('statement:parties.combobox.placeholder')}
      clearable={clearable}
      {...rest}
    />
  );
}
