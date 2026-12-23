import { useMemo, useState } from 'react';

import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { Combobox } from '../../../shared/ui/index.js';
import { useEngagements } from '../model/queries.js';

export interface PickedClient {
  id: string;
  name: string;
}

export interface ClientPickerProps {
  firmId: string | null;
  value: PickedClient | null;
  onChange: (next: PickedClient | null) => void;
  /** Clients left out of the list, e.g. the ones already chosen. */
  exclude?: ReadonlySet<string>;
  clearable?: boolean;
  disabled?: boolean;
  placeholder?: string;
  emptyText?: string;
  /** Wired by `FormField`. */
  id?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

/** Picks one of the firm's active clients (only the ones the user can reach), searched on the server. */
export function ClientPicker({ firmId, value, onChange, exclude, ...rest }: ClientPickerProps) {
  const [search, setSearch] = useState('');
  const term = useDebouncedValue(search.trim(), 250);
  const clients = useEngagements(firmId, { status: 'active', page: 1, pageSize: 30, ...(term.length >= 2 ? { search: term } : {}) });
  const options = useMemo(() => {
    const found = (clients.data?.data ?? [])
      .filter((c) => !exclude?.has(c.companyId))
      .map((c) => ({ value: c.companyId, label: c.companyName, ...(c.companyGstin ? { hint: c.companyGstin } : {}) }));
    return value && !found.some((o) => o.value === value.id) ? [{ value: value.id, label: value.name }, ...found] : found;
  }, [clients.data, exclude, value]);

  return (
    <Combobox
      {...rest}
      options={options}
      value={value?.id ?? null}
      loading={clients.isFetching}
      onSearchChange={setSearch}
      onValueChange={(next) => onChange(next ? { id: next, name: options.find((o) => o.value === next)?.label ?? '' } : null)}
    />
  );
}
