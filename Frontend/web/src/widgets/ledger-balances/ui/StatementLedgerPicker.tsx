import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { accountingKeys } from '../../../shared/api/accounting.js';
import { getLedgerBalances } from '../../../shared/api/accountingReports.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { useAccountingTranslation } from '../../../shared/i18n/index.js';
import { Combobox } from '../../../shared/ui/index.js';

export interface StatementLedgerPickerProps {
  /** The ledger being shown, if any, so the box names it. */
  selected: { id: string; name: string; groupName: string } | null;
  /** Used only to ask for balances; any date inside the books works. */
  asOf: string;
  onSelect: (ledgerId: string) => void;
}

/**
 * Picks the ledger whose statement to open. Searches `ledger-balances` (gated by `reports.view`,
 * like the statement itself) rather than Masters, so a reports reader without Masters access can
 * still choose a ledger.
 */
export function StatementLedgerPicker({ selected, asOf, onSelect }: StatementLedgerPickerProps) {
  const { t } = useAccountingTranslation();
  const companyKey = useCompanyKey();
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search.trim(), 220);
  const params = { asOf, search: debounced || undefined, nonZeroOnly: false, pageSize: 30 };
  const query = useQuery({
    queryKey: accountingKeys.balances(companyKey, { picker: true, ...params }),
    queryFn: () => getLedgerBalances(params),
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });

  const options = (query.data?.data ?? []).map((l) => ({ value: l.ledgerId, label: l.name, hint: l.groupName }));
  if (selected && !options.some((o) => o.value === selected.id)) {
    options.unshift({ value: selected.id, label: selected.name, hint: selected.groupName });
  }

  return (
    <Combobox
      options={options}
      value={selected?.id ?? null}
      onValueChange={(id) => {
        if (id) onSelect(id);
      }}
      onSearchChange={setSearch}
      loading={query.isFetching && debounced !== search.trim()}
      emptyText={t('accounting:ledgerPicker.empty')}
      placeholder={t('accounting:ledgerPicker.placeholder')}
      aria-label={t('accounting:ledgerStatement.pick')}
      autoSelect
      className="w-full sm:w-80"
    />
  );
}
