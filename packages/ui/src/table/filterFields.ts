import type { ReactNode } from 'react';

import type { ComboboxOption } from '../components/Combobox.js';

/** Every filter in use, by name. All text, so it can live in the page's address: a tick is `"true"`, several choices are joined by commas. */
export type FilterValues = Record<string, string | undefined>;

export interface FilterOption {
  value: string;
  label: string;
}

interface FieldBase {
  name: string;
  label: string;
  placeholder?: string | undefined;
  /** Leaves the filter out, for one that only some lists have. */
  hidden?: boolean | undefined;
}

export type FilterField =
  | (FieldBase & { type: 'text' })
  | (FieldBase & { type: 'date'; max?: string | undefined })
  /** `on` is the value of a tick; default `"true"`. */
  | (FieldBase & { type: 'checkbox'; on?: string | undefined })
  /** One choice. The first line of the list, "Any" unless `placeholder` says otherwise, means no filter. */
  | (FieldBase & { type: 'select'; options: readonly FilterOption[] })
  | (FieldBase & { type: 'multiselect'; options: readonly FilterOption[] })
  /** One choice from a long list, found by typing. */
  | (FieldBase & { type: 'combobox'; options: readonly ComboboxOption[]; loading?: boolean | undefined; emptyText?: string | undefined })
  /** Two dates, kept under two names of their own, e.g. `dateFrom` and `dateTo`. */
  | (Omit<FieldBase, 'name'> & { type: 'daterange'; from: string; to: string })
  /** Any other control, such as a customer picker that searches the server. `format` words its tag. */
  | (FieldBase & {
      type: 'custom';
      render: (control: { id: string; value: string | undefined; onChange: (value: string | null) => void }) => ReactNode;
      format: (value: string) => string;
    });

/** A list, or a function of what is picked so far when one filter decides what another offers. */
export type FilterFields = readonly FilterField[] | ((picked: FilterValues) => readonly FilterField[]);

export function fieldsFor(fields: FilterFields, picked: FilterValues): readonly FilterField[] {
  return (typeof fields === 'function' ? fields(picked) : fields).filter((field) => !field.hidden);
}

export function fieldNames(field: FilterField): string[] {
  return field.type === 'daterange' ? [field.from, field.to] : [field.name];
}

export const splitChoices = (value: string | undefined): string[] => (value ? value.split(',') : []);

/** `2026-12-05` as people write it: `05-12-2026`. */
const showDate = (iso: string) => iso.split('-').reverse().join('-');

/**
 * What Apply hands over: every filter of the panel by name, `null` for one that is not in use. A filter that left
 * the panel, or a choice no longer on offer, because of what another one now says is cleared too.
 */
export function toApply(fields: FilterFields, picked: FilterValues, inUse: FilterValues): Record<string, string | null> {
  const before = fieldsFor(fields, inUse).flatMap(fieldNames);
  const out: Record<string, string | null> = Object.fromEntries(before.map((name) => [name, null]));
  for (const field of fieldsFor(fields, picked)) {
    for (const name of fieldNames(field)) {
      const value = picked[name]?.trim() || null;
      // An empty list is one that has not arrived yet, so it says nothing about the choice.
      const gone = value !== null && field.type === 'select' && field.options.length > 0 && !field.options.some((o) => o.value === value);
      out[name] = gone ? null : value;
    }
  }
  return out;
}

export interface FilterTag {
  /** The filters this tag stands for; taking it off clears them. */
  names: string[];
  label: string;
}

/** One tag per filter in use, in the order of the panel. */
export function filterTags(fields: FilterFields, values: FilterValues, range: (from?: string, to?: string) => string): FilterTag[] {
  return fieldsFor(fields, values).flatMap((field): FilterTag[] => {
    if (field.type === 'daterange') {
      const from = values[field.from];
      const to = values[field.to];
      if (!from && !to) return [];
      return [{ names: [field.from, field.to], label: `${field.label}: ${range(from && showDate(from), to && showDate(to))}` }];
    }
    const value = values[field.name];
    if (!value) return [];
    const tag = (shown: string) => [{ names: [field.name], label: `${field.label}: ${shown}` }];
    switch (field.type) {
      case 'checkbox':
        return [{ names: [field.name], label: field.label }];
      case 'select':
      case 'combobox':
      case 'multiselect': {
        const names = splitChoices(value).flatMap((v) => field.options.find((o) => o.value === v)?.label ?? []);
        // A choice the list does not know still filters, so it still gets a tag to take off.
        return names.length ? tag(names.join(', ')) : [{ names: [field.name], label: field.label }];
      }
      case 'date':
        return tag(showDate(value));
      case 'custom':
        return tag(field.format(value));
      case 'text':
        return tag(value);
    }
  });
}
