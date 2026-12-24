import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { listMasters, mastersKeys } from '../../../shared/api/masters.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { stateName, usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { Combobox } from '../../../shared/ui/index.js';
import type { PurchaseSupplierOption } from '../model/form.js';

export interface PurchaseSupplierComboboxProps {
  value: PurchaseSupplierOption | null;
  onChange: (supplier: PurchaseSupplierOption | null) => void;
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

/**
 * Searches the company's active suppliers on the server as the user types (`GET /masters/parties?type=supplier&status=active&search=`;
 * a "both" party is a supplier too), over the shared `Combobox`. The hint shows the GSTIN (or "Unregistered") and the
 * state so two suppliers of one name can be told apart.
 */
export function PurchaseSupplierCombobox({ value, onChange, id, className, placeholder, clearable, disabled, autoSelect, companyId, ...aria }: PurchaseSupplierComboboxProps) {
  const { t } = usePurchaseTranslation();
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search.trim(), SEARCH_DELAY_MS);
  const query = { search: debounced || undefined, status: 'active' as const, type: 'supplier' as const, pageSize: RESULT_LIMIT, sort: 'name:asc' };
  const result = useQuery({
    queryKey: mastersKeys.list(companyKey, 'parties', query),
    queryFn: () => listMasters('parties', query, companyId),
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });

  const { options, byId } = useMemo(() => {
    const map = new Map<string, PurchaseSupplierOption>();
    for (const p of result.data?.data ?? []) map.set(p.id, { id: p.id, name: p.name, gstin: p.gstin, stateCode: p.stateCode, creditDays: p.creditDays });
    if (value && !map.has(value.id)) map.set(value.id, value);
    const list = [...map.values()].map((c) => ({
      value: c.id,
      label: c.name,
      hint: [c.gstin ?? t('purchase:supplier.unregistered'), stateName(t, c.stateCode)].filter(Boolean).join(' · '),
    }));
    return { options: list, byId: map };
  }, [result.data, value, t]);

  return (
    <Combobox
      options={options}
      value={value?.id ?? null}
      onValueChange={(next) => onChange(next ? (byId.get(next) ?? null) : null)}
      onSearchChange={setSearch}
      loading={result.isFetching && debounced !== search.trim()}
      emptyText={t('purchase:supplierPicker.empty')}
      placeholder={placeholder ?? t('purchase:supplierPicker.placeholder')}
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
