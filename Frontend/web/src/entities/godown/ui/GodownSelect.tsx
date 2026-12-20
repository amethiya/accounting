import { useMemo } from 'react';

import { useInventoryTranslation } from '../../../shared/i18n/index.js';
import { Select } from '../../../shared/ui/index.js';
import { useGodownOptions } from '../model/queries.js';

/** Sentinel for "all godowns": Radix Select reserves the empty string for clearing back to the placeholder. */
const ALL = '__all__';

export interface GodownSelectProps {
  /** The chosen godown id, or `undefined` for all godowns. */
  value: string | undefined;
  onChange: (godownId: string | undefined) => void;
  'aria-label'?: string | undefined;
  className?: string | undefined;
}

/** Picks one of the company's active godowns, or all of them. Options come from the server; nothing is typed in. */
export function GodownSelect({ value, onChange, 'aria-label': ariaLabel, className }: GodownSelectProps) {
  const { t } = useInventoryTranslation();
  const query = useGodownOptions();
  const options = useMemo(() => {
    const godowns = query.data?.data ?? [];
    const list = godowns.map((g) => ({ value: g.id, label: g.name }));
    // A godown named in the URL that is no longer active still shows by id until the user changes it.
    if (value && !list.some((o) => o.value === value)) list.push({ value, label: t('inventory:godown.unknown') });
    return [{ value: ALL, label: t('inventory:godown.all') }, ...list];
  }, [query.data, value, t]);

  return (
    <Select
      aria-label={ariaLabel ?? t('inventory:godown.select')}
      options={options}
      value={value ?? ALL}
      onValueChange={(v) => onChange(v === ALL ? undefined : v)}
      {...(className ? { className } : {})}
    />
  );
}
