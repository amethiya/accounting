import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { listMasters, mastersKeys } from '../../../shared/api/masters.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { useAccountingTranslation } from '../../../shared/i18n/index.js';
import { Combobox } from '../../../shared/ui/index.js';

/** What a picked ledger carries. The name and group travel with the id so a form never needs a second lookup to label it. */
export interface LedgerOption {
  id: string;
  name: string;
  groupName: string;
}

export interface LedgerComboboxProps {
  /** The picked ledger, or null. Its label is shown even when the current search results do not include it. */
  value: LedgerOption | null;
  onChange: (ledger: LedgerOption | null) => void;
  /** Turns a ledger's `groupId` into the group's name for the hint. Without it no group is shown. */
  groupNameOf?: ((groupId: string) => string) | undefined;
  id?: string | undefined;
  className?: string | undefined;
  inputClassName?: string | undefined;
  placeholder?: string | undefined;
  clearable?: boolean | undefined;
  disabled?: boolean | undefined;
  /** Keyboard-first entry: Enter or Tab picks the first match. */
  autoSelect?: boolean | undefined;
  openOnFocus?: boolean | undefined;
  /** Search this client's ledgers instead of the acting company's (the practice review screen, T-1102 D6). */
  companyId?: string | undefined;
  'aria-label'?: string | undefined;
  'aria-invalid'?: boolean | undefined;
  'aria-describedby'?: string | undefined;
  'aria-required'?: boolean | undefined;
}

const SEARCH_DELAY_MS = 220;
const RESULT_LIMIT = 30;

/**
 * Searches the company's active ledgers on the server as the user types (`GET /masters/ledgers?
 * status=active&search=`), over the shared `Combobox`. Debounced, so one request per settled
 * query; results are cached per company.
 */
export function LedgerCombobox({
  value,
  onChange,
  groupNameOf,
  id,
  className,
  inputClassName,
  placeholder,
  clearable,
  disabled,
  autoSelect,
  openOnFocus,
  companyId,
  ...aria
}: LedgerComboboxProps) {
  const { t } = useAccountingTranslation();
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search.trim(), SEARCH_DELAY_MS);
  const query = { search: debounced || undefined, status: 'active' as const, pageSize: RESULT_LIMIT, sort: 'name:asc' };
  const result = useQuery({
    queryKey: mastersKeys.list(companyKey, 'ledgers', query),
    queryFn: () => listMasters('ledgers', query, companyId),
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });

  const { options, byId } = useMemo(() => {
    const map = new Map<string, LedgerOption>();
    for (const ledger of result.data?.data ?? []) {
      map.set(ledger.id, { id: ledger.id, name: ledger.name, groupName: groupNameOf?.(ledger.groupId) ?? '' });
    }
    // The picked ledger must stay selectable-looking even if the current results do not list it.
    if (value && !map.has(value.id)) map.set(value.id, value);
    // Best match first: what was typed exactly, then names that start with it, then the rest in the server's order.
    const q = search.trim().toLowerCase();
    const rank = (name: string): number => {
      const n = name.toLowerCase();
      return !q ? 0 : n === q ? 0 : n.startsWith(q) ? 1 : n.split(/\s+/).some((w) => w.startsWith(q)) ? 2 : 3;
    };
    const ordered = [...map.values()]
      .map((l, i) => ({ l, i }))
      .sort((a, b) => rank(a.l.name) - rank(b.l.name) || a.i - b.i)
      .map((x) => x.l);
    const list = ordered.map((l) => ({ value: l.id, label: l.name, ...(l.groupName ? { hint: l.groupName } : {}) }));
    return { options: list, byId: map };
  }, [result.data, groupNameOf, value, search]);

  return (
    <Combobox
      options={options}
      value={value?.id ?? null}
      onValueChange={(next) => onChange(next ? (byId.get(next) ?? null) : null)}
      onSearchChange={setSearch}
      loading={result.isFetching && debounced !== search.trim()}
      emptyText={t('accounting:ledgerPicker.empty')}
      placeholder={placeholder ?? t('accounting:ledgerPicker.placeholder')}
      {...(id ? { id } : {})}
      {...(className ? { className } : {})}
      {...(inputClassName ? { inputClassName } : {})}
      {...(clearable !== undefined ? { clearable } : {})}
      {...(disabled !== undefined ? { disabled } : {})}
      {...(autoSelect !== undefined ? { autoSelect } : {})}
      {...(openOnFocus !== undefined ? { openOnFocus } : {})}
      {...(aria['aria-label'] ? { 'aria-label': aria['aria-label'] } : {})}
      {...(aria['aria-invalid'] ? { 'aria-invalid': aria['aria-invalid'] } : {})}
      {...(aria['aria-describedby'] ? { 'aria-describedby': aria['aria-describedby'] } : {})}
      {...(aria['aria-required'] ? { 'aria-required': aria['aria-required'] } : {})}
    />
  );
}
