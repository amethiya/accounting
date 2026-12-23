import { AlertCircle } from 'lucide-react';

import { FieldControl } from './FieldControl.js';
import { resolveDynamic } from './types.js';
import type { FormFieldConfig } from './types.js';
import { FormField } from '../components/FormField.js';
import { Label } from '../components/Label.js';
import { cn } from '../lib/cn.js';

export interface FormFieldRowProps<V extends object> {
  field: FormFieldConfig<V>;
  values: V;
  id: string;
  error: string | undefined;
  onChange: (next: unknown) => void;
}

/** One input with its label, hint and error. A tick box or switch has its label beside it; everything else has it above. */
export function FormFieldRow<V extends object>({ field, values, id, error, onChange }: FormFieldRowProps<V>) {
  const hint = resolveDynamic(field.hint, values);
  const required = Boolean(resolveDynamic(field.required, values));
  const wide = field.wide === true || field.type === 'textarea';
  const control = <FieldControl field={field} value={values[field.name]} values={values} onChange={onChange} />;

  if (field.type === 'checkbox' || field.type === 'switch') {
    const noteId = error || hint ? `${id}-note` : undefined;
    return (
      <div data-field={field.name} className={cn('flex min-w-0 items-start gap-2 self-center', wide && 'md:col-span-full')}>
        <span className="inline-flex pt-0.5">
          <FieldControl field={field} value={values[field.name]} values={values} onChange={onChange} id={id} aria-invalid={error ? true : undefined} aria-describedby={noteId} aria-required={required || undefined} />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <Label htmlFor={id}>
            {field.label}
            {required ? <span aria-hidden="true" className="text-danger"> *</span> : null}
          </Label>
          {error ? (
            <p id={noteId} className="flex items-center gap-1 text-sm text-danger">
              <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              {error}
            </p>
          ) : hint ? (
            <p id={noteId} className="text-sm text-text-subtle">{hint}</p>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div data-field={field.name} className={cn('min-w-0', wide && 'md:col-span-full')}>
      <FormField id={id} label={field.label} required={required} {...(hint ? { hint } : {})} {...(error ? { error } : {})}>
        {control}
      </FormField>
    </div>
  );
}
