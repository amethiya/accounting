import { cloneElement } from 'react';

import { resolveDynamic } from './types.js';
import type { DateRange, FieldOption, FormFieldConfig } from './types.js';
import { useFieldOptions } from './useFieldOptions.js';
import { Button } from '../components/Button.js';
import { Checkbox } from '../components/Checkbox.js';
import { CheckboxGroup } from '../components/CheckboxGroup.js';
import { Combobox } from '../components/Combobox.js';
import { DateRangePicker } from '../components/DateRangePicker.js';
import { MoneyField, PercentField, PlainNumberField, QuantityField, RateField } from '../components/DecimalField.js';
import { FileInput } from '../components/FileInput.js';
import { Input } from '../components/Input.js';
import { MultiSelect } from '../components/MultiSelect.js';
import { PasswordInput } from '../components/PasswordInput.js';
import { RadioCards } from '../components/RadioCards.js';
import { RadioGroup } from '../components/RadioGroup.js';
import { SegmentedControl } from '../components/SegmentedControl.js';
import { Select } from '../components/Select.js';
import { Switch } from '../components/Switch.js';
import { Textarea } from '../components/Textarea.js';
import { useUiText } from '../text/useUiText.js';

export interface FieldControlProps<V extends object> {
  field: FormFieldConfig<V>;
  value: unknown;
  onChange: (next: unknown) => void;
  /** Everything typed so far, for settings that depend on other inputs. */
  values?: V | undefined;
  id?: string | undefined;
  disabled?: boolean | undefined;
  'aria-invalid'?: boolean | undefined;
  'aria-describedby'?: string | undefined;
  'aria-required'?: boolean | undefined;
}

/** Inputs that show a list of choices. */
const LIST_TYPES = new Set(['select', 'combobox', 'multiSelect', 'checkboxGroup', 'radio', 'radioCards', 'segmented']);

/**
 * Draws ONE input from its description, without its label or error text. `Form` puts those around it; a filter panel can use
 * this on its own. To add a new kind of input: add its name to `FieldType` and one `case` here.
 */
export function FieldControl<V extends object>(props: FieldControlProps<V>) {
  return LIST_TYPES.has(props.field.type) ? <ListControl {...props} /> : <PlainControl {...props} />;
}

/** Leaves out the settings that were not given, so a control falls back to its own default. */
function given<T extends object>(settings: T): { [K in keyof T]?: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(settings).filter(([, v]) => v !== undefined)) as { [K in keyof T]?: Exclude<T[K], undefined> };
}

function useShared<V extends object>({ field, values, id, disabled, ...aria }: Omit<FieldControlProps<V>, 'value' | 'onChange'>) {
  const all = values ?? ({} as V);
  return { all, off: disabled === true || resolveDynamic(field.disabled, all) === true, wiring: given({ id, ...aria }) };
}

function PlainControl<V extends object>({ value, onChange, ...rest }: FieldControlProps<V>) {
  const { field } = rest;
  const { all, off, wiring } = useShared(rest);
  const text = typeof value === 'string' ? value : '';
  const type = (typed: string) => onChange(field.uppercase ? typed.toUpperCase() : typed);
  const rules = field.validation ?? {};
  const shared = { ...wiring, name: field.name, disabled: off, ...given({ placeholder: resolveDynamic(field.placeholder, all) }) };
  const typing = { ...shared, value: text, ...given({ maxLength: rules.maxLength, autoComplete: field.autoComplete, autoFocus: field.autoFocus, inputMode: field.inputMode }) };

  switch (field.type) {
    case 'custom': {
      const control = field.render?.({ value, onChange, values: all, disabled: off, id: rest.id });
      return control ? cloneElement(control, wiring) : null;
    }
    case 'textarea':
      return <Textarea {...typing} rows={field.rows ?? 3} onChange={(e) => type(e.target.value)} />;
    case 'password':
      return <PasswordInput {...typing} onChange={(e) => onChange(e.target.value)} />;
    case 'number':
      return <Input inputMode="numeric" {...typing} maxLength={rules.maxLength ?? 9} onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))} />;
    case 'decimal':
      return <PlainNumberField {...shared} value={text} onChange={onChange} />;
    case 'money':
      return <MoneyField {...shared} value={text} onChange={onChange} />;
    case 'rate':
      return <RateField {...shared} value={text} onChange={onChange} />;
    case 'quantity':
      return <QuantityField {...shared} value={text} onChange={onChange} />;
    case 'percent':
      return <PercentField {...shared} value={text} onChange={onChange} />;
    case 'date':
    case 'month':
    case 'time':
      return <Input type={field.type} {...typing} {...given({ min: rules.min, max: rules.max })} onChange={(e) => onChange(e.target.value)} />;
    case 'dateRange': {
      const range = (value ?? { from: null, to: null }) as DateRange;
      const { 'aria-describedby': describedBy } = wiring;
      return <DateRangePicker {...given({ id: rest.id, 'aria-describedby': describedBy })} label={field.label} hideLabel className="w-full" from={range.from} to={range.to} disabled={off} onChange={onChange} />;
    }
    case 'checkbox':
      return <Checkbox {...wiring} name={field.name} checked={value === true} disabled={off} onChange={(e) => onChange(e.target.checked)} />;
    case 'switch':
      return <Switch {...wiring} name={field.name} checked={value === true} disabled={off} onChange={(e) => onChange(e.target.checked)} />;
    case 'file':
      return <FileInput {...given({ id: rest.id, accept: field.accept, multiple: field.multiple, 'aria-describedby': wiring['aria-describedby'] })} aria-invalid={wiring['aria-invalid']} value={(value ?? []) as File[]} disabled={off} onValueChange={onChange} />;
    case 'email':
      return <Input type="email" {...typing} onChange={(e) => onChange(e.target.value)} />;
    case 'phone':
      return <Input type="tel" inputMode="tel" {...typing} onChange={(e) => onChange(e.target.value)} />;
    default:
      return <Input {...typing} onChange={(e) => type(e.target.value)} />;
  }
}

/** Radix keeps the empty value for "nothing chosen", so a real "None" choice travels under this name. */
const EMPTY_CHOICE = '__empty__';

function ListControl<V extends object>({ value, onChange, ...rest }: FieldControlProps<V>) {
  const { field } = rest;
  const { all, off: turnedOff, wiring } = useShared(rest);
  const words = useUiText();
  const placeholderText = resolveDynamic(field.placeholder, all);
  const list = useFieldOptions(field, value, all);
  const options = list.options.map((o): Choice => given(o) as Choice);
  const one = typeof value === 'string' ? value : '';
  const many = Array.isArray(value) ? (value as string[]) : [];
  const off = turnedOff || list.waiting;
  const labelled = { ...wiring, 'aria-label': field.label, disabled: off };

  if (list.failed) {
    return (
      <div {...given({ id: rest.id })} role="alert" className="flex min-h-10 flex-wrap items-center gap-2 text-sm text-danger">
        {words.form.optionsFailed}
        <Button type="button" size="sm" variant="secondary" onClick={list.retry}>
          {words.form.tryAgain}
        </Button>
      </div>
    );
  }

  switch (field.type) {
    case 'combobox':
      return (
        <Combobox
          {...labelled}
          {...given({ placeholder: placeholderText, emptyText: field.emptyText, clearable: field.clearable, onSearchChange: list.onSearch })}
          options={options}
          loading={list.loading}
          value={one || null}
          onValueChange={(v) => onChange(v ?? '')}
        />
      );
    case 'multiSelect':
      return (
        <MultiSelect
          {...labelled}
          disabled={off || list.loading}
          options={options}
          value={many}
          onValueChange={onChange}
          addLabel={list.loading ? words.combobox.loading : (field.addLabel ?? placeholderText ?? words.select.placeholder)}
        />
      );
    case 'checkboxGroup':
      return <CheckboxGroup {...labelled} {...given({ columns: field.columns })} options={options} value={many} onValueChange={onChange} />;
    case 'radio':
      return <RadioGroup {...labelled} options={options} value={one} onValueChange={onChange} />;
    case 'radioCards':
      return <RadioCards {...labelled} {...given({ columns: field.columns })} options={options} value={one} onValueChange={onChange} />;
    case 'segmented':
      return <SegmentedControl {...labelled} options={options} value={one} onValueChange={onChange} />;
    default: {
      const hasEmptyChoice = options.some((o) => o.value === '');
      const placeholder = list.loading ? words.combobox.loading : placeholderText;
      return (
        <Select
          {...labelled}
          disabled={off || list.loading}
          {...given({ placeholder })}
          options={options.map((o) => (o.value === '' ? { ...o, value: EMPTY_CHOICE } : o))}
          value={one === '' && hasEmptyChoice ? EMPTY_CHOICE : one}
          onValueChange={(v) => onChange(v === EMPTY_CHOICE ? '' : v)}
        />
      );
    }
  }
}

/** A `FieldOption` whose optional settings are either present or absent, which is what the controls accept. */
type Choice = { [K in keyof FieldOption]: Exclude<FieldOption[K], undefined> };
