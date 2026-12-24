import type { InputHTMLAttributes, ReactElement } from 'react';

/** Every kind of input a form or a filter can show. The value each one holds is given on the right. */
export type FieldType =
  | 'text' //          string
  | 'email' //         string
  | 'phone' //         string
  | 'password' //      string
  | 'textarea' //      string
  | 'number' //        string of digits ("30"); sent as a number
  | 'decimal' //       string ("12.5"), any plain figure
  | 'money' //         string ("1250.00"), shown with ₹
  | 'rate' //          string ("12.3750"), a price per unit, shown with ₹
  | 'quantity' //      string ("10.5")
  | 'percent' //       string ("18"), shown with %
  | 'date' //          string ("2026-04-01")
  | 'month' //         string ("2026-04")
  | 'time' //          string ("09:30")
  | 'dateRange' //     { from, to }, each a date string or null
  | 'select' //        string: one choice from a short list
  | 'combobox' //      string: one choice from a long list, found by typing
  | 'multiSelect' //   string[]: several choices, shown as tags in the box
  | 'checkbox' //      boolean
  | 'switch' //        boolean
  | 'checkboxGroup' // string[]: several tick boxes, all visible
  | 'radio' //         string: plain radio buttons
  | 'radioCards' //    string: radio choices as cards, with an explanation each
  | 'segmented' //     string: two or three short choices side by side
  | 'file' //          File[]
  | 'custom'; //       anything: `render` draws it

export interface FieldOption {
  /** An empty value is a real choice, such as "None". */
  value: string;
  label: string;
  /** A second line that explains the choice (radio, radioCards, checkboxGroup, multiSelect). */
  description?: string | undefined;
  /** Muted text at the end of the row (combobox, multiSelect). */
  hint?: string | undefined;
  disabled?: boolean | undefined;
}

export interface DateRange {
  from: string | null;
  to: string | null;
}

/** What is wrong with one field: a code the portal words in the person's language, or ready text. */
export type FieldProblem = { code: string; params?: Record<string, string | number> | undefined } | { text: string };

/** A setting that is either fixed or worked out from what is typed so far. */
export type Dynamic<T, V> = T | ((values: V) => T);

export interface FieldRules<V> {
  minLength?: number | undefined;
  /** Typing also stops at this many characters. */
  maxLength?: number | undefined;
  /** Smallest number, amount or date allowed. */
  min?: string | number | undefined;
  /** Largest number, amount or date allowed. */
  max?: string | number | undefined;
  pattern?: RegExp | undefined;
  /** Your own words for when a rule above is broken, instead of the built-in ones. */
  message?: Dynamic<string, V> | undefined;
  /** Any other rule. Answer the text to show, or nothing when the value is fine. */
  custom?: ((value: unknown, values: V) => string | undefined) | undefined;
}

/** One input, described by data. `Form` and the table's filters both draw their inputs from this. */
export interface FormFieldConfig<V extends object = Record<string, unknown>> {
  /** Which value this input holds. */
  name: keyof V & string;
  type: FieldType;
  label: string;
  /** The id in the page. Made from the name when left out. */
  id?: string | undefined;
  hint?: Dynamic<string | undefined, V> | undefined;
  placeholder?: Dynamic<string, V> | undefined;
  /** Shows the red star and refuses a blank. Give text instead of `true` to say it in your own words ("Choose a company."). */
  required?: Dynamic<boolean | string, V> | undefined;
  disabled?: Dynamic<boolean, V> | undefined;
  /** Shown only while this answers true. A hidden input is not checked, but its value is still sent. */
  show?: ((values: V) => boolean) | undefined;
  /** Takes the whole row. */
  wide?: boolean | undefined;
  validation?: FieldRules<V> | undefined;

  // ---- Lists (select, combobox, multiSelect, radio, ...) ----
  /** The choices, when you already have them. */
  options?: Dynamic<readonly FieldOption[], V> | undefined;
  /** The caller is still fetching `options`. */
  optionsLoading?: boolean | undefined;
  /** Gets the choices from the server when the input appears. Shows "Loading", and "Try again" when it fails. */
  loadOptions?: ((values: V, signal: AbortSignal) => Promise<readonly FieldOption[]>) | undefined;
  /**
   * The inputs this list depends on, such as a city list on the state. The input stays off until they are filled; when one
   * changes, the old choice is cleared and `loadOptions` runs again.
   */
  dependsOn?: readonly (keyof V & string)[] | undefined;
  /** Combobox only: asks the server as the person types, for lists too long to fetch at once. */
  searchOptions?: ((search: string, values: V, signal: AbortSignal) => Promise<readonly FieldOption[]>) | undefined;
  /** With `searchOptions`: the choice already made, so that its name shows before any search. */
  selectedOption?: FieldOption | undefined;
  /** Combobox only: tells the caller what is typed, when the caller does the searching itself. */
  onSearch?: ((search: string) => void) | undefined;
  /** Combobox: what to say when nothing matches. */
  emptyText?: string | undefined;
  /** Combobox: offer a button that takes the choice out again. */
  clearable?: boolean | undefined;
  /** MultiSelect: the words on its button, e.g. "Add customer". */
  addLabel?: string | undefined;

  // ---- Small extras ----
  /** Turns what is typed into capital letters (GSTIN, PAN, IFSC). */
  uppercase?: boolean | undefined;
  autoComplete?: string | undefined;
  autoFocus?: boolean | undefined;
  inputMode?: InputHTMLAttributes<HTMLInputElement>['inputMode'] | undefined;
  /** Textarea height. */
  rows?: number | undefined;
  /** RadioCards and checkboxGroup: how many side by side. */
  columns?: number | undefined;
  /** File: endings the picker offers, e.g. ".pdf,.jpg". */
  accept?: string | undefined;
  /** File: allow more than one. */
  multiple?: boolean | undefined;

  /** `custom` only: draws one control. The form adds the id, label and error wiring to the element you return. */
  render?: ((control: CustomControl<V>) => ReactElement) | undefined;
}

export interface CustomControl<V extends object> {
  value: unknown;
  onChange: (next: unknown) => void;
  values: V;
  disabled: boolean;
  id: string | undefined;
}

export function resolveDynamic<T, V>(setting: Dynamic<T, V> | undefined, values: V): T | undefined {
  return typeof setting === 'function' ? (setting as (values: V) => T)(values) : setting;
}
