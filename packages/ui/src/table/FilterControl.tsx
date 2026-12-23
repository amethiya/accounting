import { useId } from 'react';

import { splitChoices } from './filterFields.js';
import type { FilterField, FilterValues } from './filterFields.js';
import { Checkbox } from '../components/Checkbox.js';
import { Combobox } from '../components/Combobox.js';
import { DateRangePicker } from '../components/DateRangePicker.js';
import { Input } from '../components/Input.js';
import { Label } from '../components/Label.js';
import { MultiSelect } from '../components/MultiSelect.js';
import { Select } from '../components/Select.js';
import { useUiText } from '../text/useUiText.js';

/** A Radix select cannot hold an empty value, so "no filter" needs a word of its own. */
const ANY = '__any__';

export interface FilterControlProps {
  field: FilterField;
  picked: FilterValues;
  onPick: (values: Record<string, string | null>) => void;
}

/** One filter in the panel: its label and the control its `type` asks for. */
export function FilterControl({ field, picked, onPick }: FilterControlProps) {
  const text = useUiText();
  const id = useId();

  if (field.type === 'daterange') {
    return (
      <div className="flex min-w-0 flex-col gap-1.5">
        <span aria-hidden="true" className="text-sm font-medium text-text">
          {field.label}
        </span>
        <DateRangePicker
          label={field.label}
          from={picked[field.from] ?? null}
          to={picked[field.to] ?? null}
          onChange={(range) => onPick({ [field.from]: range.from, [field.to]: range.to })}
          className="w-full"
        />
      </div>
    );
  }

  const value = picked[field.name];
  const pick = (next: string | null) => onPick({ [field.name]: next });

  if (field.type === 'checkbox') {
    return (
      <div className="flex min-h-10 items-center self-end">
        <Checkbox label={field.label} checked={value === (field.on ?? 'true')} onChange={(e) => pick(e.target.checked ? (field.on ?? 'true') : null)} />
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{field.label}</Label>
      {field.type === 'select' ? (
        <Select
          id={id}
          options={[{ value: ANY, label: field.placeholder ?? text.filterBar.any }, ...field.options]}
          value={value ?? ANY}
          onValueChange={(next) => pick(next === ANY ? null : next)}
          className="w-full"
        />
      ) : field.type === 'combobox' ? (
        <Combobox
          id={id}
          options={[...field.options]}
          value={value ?? null}
          onValueChange={pick}
          clearable
          loading={field.loading ?? false}
          placeholder={field.placeholder ?? text.combobox.placeholder}
          emptyText={field.emptyText ?? text.combobox.noResults}
        />
      ) : field.type === 'multiselect' ? (
        <MultiSelect
          id={id}
          aria-label={field.label}
          options={[...field.options]}
          value={splitChoices(value)}
          onValueChange={(next) => pick(next.join(',') || null)}
          addLabel={field.placeholder ?? text.filterBar.choose}
          className="w-full"
        />
      ) : field.type === 'custom' ? (
        field.render({ id, value, onChange: pick })
      ) : (
        <Input id={id} type={field.type} value={value ?? ''} max={field.type === 'date' ? field.max : undefined} placeholder={field.placeholder} onChange={(e) => pick(e.target.value || null)} />
      )}
    </div>
  );
}
