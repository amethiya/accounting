import { useMemo, useState } from 'react';

import { useUqcCodes } from '../../../entities/gst/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { Combobox, Input } from '../../../shared/ui/index.js';

const MAX_UNIT_LENGTH = 12;

export interface UnitFieldProps {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  name?: string;
  id?: string;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
}

/** The platform list stores descriptions in capitals ("KILOGRAMS"); show them as "Kilograms". */
function sentenceCase(text: string): string {
  const lower = text.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/** A typed unit is upper-cased and cut at the field limit; text from a picked "KGS — Kilograms" row is just the code. */
function cleanUnit(raw: string): string {
  const code = raw.split(' — ')[0] ?? raw;
  return code.toUpperCase().slice(0, MAX_UNIT_LENGTH);
}

/**
 * The item's Unit (T-1912 D7, Q-GST-21 A). With `gst.view` it suggests the GST unit quantity codes ("KGS — Kilograms") but still
 * accepts any free text, which can be mapped to a UQC later in GST settings. Without `gst.view` (or while the list loads) it is
 * the plain text input, so a role that cannot read GST data loses nothing.
 */
export function UnitField({ value, onChange, onBlur, name, id, 'aria-label': ariaLabel, 'aria-invalid': ariaInvalid }: UnitFieldProps) {
  const canSuggest = usePermission('gst.view');
  const codes = useUqcCodes();
  const [query, setQuery] = useState('');

  const options = useMemo(() => {
    const list = (codes.data?.items ?? []).map((c) => ({ value: c.code, label: `${c.code} — ${sentenceCase(c.description)}` }));
    const q = query.trim().toLowerCase();
    const matching = q === '' ? list : list.filter((o) => o.label.toLowerCase().includes(q));
    // The typed text is always an option (last, so the suggestions come first), so a free-text unit stays selected and visible when the list closes.
    const current = value.trim();
    if (current !== '' && !list.some((o) => o.value === current)) matching.push({ value: current, label: current });
    return matching;
  }, [codes.data, query, value]);

  if (!canSuggest || !codes.data) {
    return (
      <Input
        {...(id ? { id } : {})}
        {...(name ? { name } : {})}
        {...(ariaLabel ? { 'aria-label': ariaLabel } : {})}
        {...(ariaInvalid ? { 'aria-invalid': ariaInvalid } : {})}
        value={value}
        maxLength={MAX_UNIT_LENGTH}
        onBlur={onBlur}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
      />
    );
  }

  return (
    <Combobox
      {...(id ? { id } : {})}
      {...(ariaLabel ? { 'aria-label': ariaLabel } : {})}
      {...(ariaInvalid ? { 'aria-invalid': ariaInvalid } : {})}
      options={options}
      value={value === '' ? null : value}
      onSearchChange={(text) => {
        setQuery(text);
        onChange(cleanUnit(text));
      }}
      onValueChange={(next) => {
        setQuery('');
        onChange(next === null ? '' : cleanUnit(next));
      }}
    />
  );
}
