import { Alert, Button, Checkbox, ConfirmDialog, FormField, FormGrid, Input, Select, Textarea } from '@books/ui';
import type { SelectOption } from '@books/ui';
import { useState } from 'react';
import type { FormEvent, ReactElement, ReactNode } from 'react';
import type { ZodType, ZodTypeDef } from 'zod';

import { MoneyField, QuantityField, RateField } from './DecimalField.js';
import { ApiError } from '../api/client.js';
import { encodeFieldIssue, translateApiError, useAppTranslation, useFieldErrorText, zodIssueToken } from '../i18n/index.js';
import { blankToNull } from '../lib/blank-to-null.js';
import { withDefined } from '../lib/optional-props.js';

export type RecordValues = Record<string, unknown>;

interface FieldBase<V extends RecordValues> {
  name: keyof V & string;
  label: string;
  hint?: string | undefined;
  required?: boolean | undefined;
  disabled?: boolean | undefined;
  /** Spans the whole form row. */
  wide?: boolean | undefined;
  /** Shown only while this answers true; a hidden field is still sent as it stands. */
  show?: ((values: V) => boolean) | undefined;
}

export type RecordField<V extends RecordValues> = FieldBase<V> &
  (
    | { kind: 'text' | 'textarea' | 'date' | 'month' | 'time' | 'money' | 'rate' | 'quantity' | 'integer'; maxLength?: number }
    | { kind: 'select'; options: SelectOption[]; placeholder?: string }
    | { kind: 'checkbox' }
    /** One control element; it receives the field's id and aria props from `FormField`. */
    | { kind: 'custom'; render: (value: unknown, onChange: (next: unknown) => void, values: V) => ReactElement }
  );

export interface RecordFormProps<V extends RecordValues, B> {
  fields: RecordField<V>[];
  initial: V;
  /** The shared request schema: the same rules the server applies. */
  schema: ZodType<B, ZodTypeDef, unknown>;
  /** Form values to the request body. The default sends blanks as `null`, integers as numbers and a picked record as its id. */
  toBody?: ((values: V) => unknown) | undefined;
  /** Throw to keep the form open; an `ApiError` is shown on the fields it names, or above the form. */
  onSubmit: (body: B, values: V) => Promise<unknown>;
  onCancel?: (() => void) | undefined;
  /** Fills other fields when one changes; answers the patch to apply. */
  derive?: ((patch: Partial<V>, values: V) => Partial<V>) | undefined;
  /** Form-only fields that are not part of the request. */
  omit?: readonly (keyof V & string)[] | undefined;
  submitLabel?: string | undefined;
  columns?: 1 | 2 | 3;
  /** Extra content under the fields (line editors, live totals). */
  children?: ((values: V, set: (patch: Partial<V>) => void, errorOf: (path: string) => string | undefined) => ReactNode) | undefined;
}

function defaultBody<V extends RecordValues>(fields: RecordField<V>[], values: V, omit: readonly string[] = []): RecordValues {
  // A picked record (party, account, item) is held as `{ id, name }` and sent as its id.
  const body = Object.fromEntries(Object.entries(blankToNull(values)).map(([k, v]) => [k, v !== null && typeof v === 'object' && 'id' in v ? v.id : v]));
  for (const f of fields) {
    const v = body[f.name];
    if (f.kind === 'integer' && typeof v === 'string') body[f.name] = Number(v);
  }
  for (const name of omit) delete body[name];
  return body;
}

/**
 * A create or edit form described by data: labelled fields, the shared Zod schema and one submit. Validation messages,
 * server field errors and the discard question behave the same on every specialist screen.
 */
export function RecordForm<V extends RecordValues, B>({ fields, initial, schema, toBody, onSubmit, onCancel, derive, omit, submitLabel, columns = 2, children }: RecordFormProps<V, B>) {
  const { t } = useAppTranslation(['common', 'errors', 'validation', 'masters']);
  const fieldError = useFieldErrorText();
  const [values, setValues] = useState<V>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState(false);

  const set = (change: Partial<V>) => {
    const patch = derive ? derive(change, values) : change;
    setDirty(true);
    setValues((prev) => ({ ...prev, ...patch }));
    setErrors((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(patch)) for (const path of Object.keys(next)) if (path === key || path.startsWith(`${key}.`)) delete next[path];
      return next;
    });
  };
  const errorOf = (path: string) => fieldError(errors[path]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    setBanner(null);
    const parsed = schema.safeParse(toBody ? toBody(values) : defaultBody(fields, values, omit));
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[issue.path.join('.')] ??= zodIssueToken(issue);
      setErrors(next);
      setBanner(t('errors:reason.REQUEST_VALIDATION_FAILED'));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await onSubmit(parsed.data, values);
    } catch (error) {
      if (error instanceof ApiError && error.fieldIssues) {
        setErrors(Object.fromEntries(Object.entries(error.fieldIssues).flatMap(([path, issues]) => (issues[0] ? [[path, encodeFieldIssue(issues[0])]] : []))));
      }
      setBanner(translateApiError(error));
    } finally {
      setBusy(false);
    }
  }

  const control = (f: RecordField<V>): ReactElement => {
    const raw = values[f.name];
    const text = typeof raw === 'string' ? raw : '';
    const change = (next: unknown) => set({ [f.name]: next } as Partial<V>);
    const disabled = f.disabled === true;
    switch (f.kind) {
      case 'custom':
        return f.render(raw, change, values);
      case 'select':
        return <Select options={f.options} value={text} onValueChange={change} disabled={disabled} {...(f.placeholder ? { placeholder: f.placeholder } : {})} />;
      case 'checkbox':
        return <Checkbox checked={raw === true} disabled={disabled} onChange={(e) => change(e.target.checked)} />;
      case 'textarea':
        return <Textarea rows={3} value={text} disabled={disabled} maxLength={f.maxLength ?? 1000} onChange={(e) => change(e.target.value)} />;
      case 'money':
        return <MoneyField value={text} onChange={change} disabled={disabled} />;
      case 'rate':
        return <RateField value={text} onChange={change} disabled={disabled} />;
      case 'quantity':
        return <QuantityField value={text} onChange={change} disabled={disabled} />;
      case 'integer':
        return <Input inputMode="numeric" value={text} disabled={disabled} maxLength={f.maxLength ?? 9} onChange={(e) => change(e.target.value.replace(/[^\d]/g, ''))} />;
      default:
        return <Input type={f.kind} value={text} disabled={disabled} maxLength={f.maxLength ?? 200} onChange={(e) => change(e.target.value)} />;
    }
  };

  return (
    <form className="flex flex-col gap-6" onSubmit={(e) => void submit(e)} noValidate>
      {banner ? <Alert tone="danger" title={banner} /> : null}
      <fieldset disabled={busy} className="flex min-w-0 flex-col gap-6">
        <FormGrid columns={columns}>
          {fields
            .filter((f) => !f.show || f.show(values))
            .map((f) => (
              <FormField
                key={f.name}
                label={f.label}
                className={f.wide || f.kind === 'textarea' ? 'md:col-span-full' : ''}
                {...(f.required ? { required: true } : {})}
                {...withDefined('hint', f.hint)}
                {...withDefined('error', errorOf(f.name))}
              >
                {control(f)}
              </FormField>
            ))}
        </FormGrid>
        {children?.(values, set, errorOf)}
      </fieldset>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel ? (
          <Button type="button" variant="secondary" disabled={busy} onClick={() => (dirty ? setAsking(true) : onCancel())}>
            {t('common:actions.cancel')}
          </Button>
        ) : null}
        <Button type="submit" loading={busy}>
          {submitLabel ?? t('common:actions.save')}
        </Button>
      </div>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t('masters:common.discard.title')}
        description={t('masters:common.discard.body')}
        confirmLabel={t('common:actions.discard')}
        tone="danger"
        onConfirm={() => {
          setAsking(false);
          onCancel?.();
        }}
      />
    </form>
  );
}
