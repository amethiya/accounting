import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import { checkField } from './checkField.js';
import { FormFieldRow } from './FormFieldRow.js';
import { FormProblem } from './FormProblem.js';
import { useFormRuntime } from './FormRuntime.js';
import type { SchemaIssue } from './FormRuntime.js';
import { sameValue, toRequestBody } from './requestBody.js';
import type { RequestBody } from './requestBody.js';
import { resolveDynamic } from './types.js';
import type { Dynamic, FieldProblem, FormFieldConfig } from './types.js';
import { Alert } from '../components/Alert.js';
import { Button } from '../components/Button.js';
import { ConfirmDialog } from '../components/ConfirmDialog.js';
import { FormActions, FormGrid, FormSection } from '../components/FormLayout.js';
import { cn } from '../lib/cn.js';
import { useWindowClose } from '../lib/WindowRoot.js';
import { useUiText } from '../text/useUiText.js';

/** A Zod schema, by its shape, so that this package does not depend on Zod. */
export interface FormSchema<B> {
  safeParse: (input: unknown) => { success: true; data: B } | { success: false; error: { issues: SchemaIssue[] } };
}

/** What a function given to the form can read and do. */
export interface FormTools<V extends object> {
  values: V;
  /** Changes one or more values, as if the person had typed them. */
  set: (patch: Partial<V>) => void;
  /** The error text of a value, also for a line inside a list: `errorOf('lines.0.rate')`. */
  errorOf: (path: string) => string | undefined;
  /** The same as pressing Cancel, for a button of your own. */
  cancel: () => void;
  busy: boolean;
  /** Something differs from what the form opened with. */
  dirty: boolean;
}

export interface FormSectionConfig<V extends object> {
  title: string;
  description?: string | undefined;
  fields: FormFieldConfig<V>[];
  columns?: 1 | 2 | 3 | undefined;
  show?: ((values: V) => boolean) | undefined;
  /** Anything that is not an input, under the section's inputs. */
  content?: ((tools: FormTools<V>) => ReactNode) | undefined;
}

export interface SubmitDetails<V extends object> {
  values: V;
  /** The names of the values that differ from what the form opened with. */
  changed: (keyof V & string)[];
}

export interface FormProps<V extends object, B> {
  /** What every input holds when the form opens. To show another record, give the form a new `key`. */
  initialValues: V;
  /** The inputs, in order. Use `sections` instead to group them under titles. */
  fields?: FormFieldConfig<V>[] | undefined;
  sections?: FormSectionConfig<V>[] | undefined;
  /** Rules shared with the server, checked together with each input's own `validation`. */
  schema?: FormSchema<B> | undefined;
  /** What is checked and sent. Left out: blanks become null, numbers become numbers, a picked record becomes its id. */
  toBody?: ((values: V) => unknown) | undefined;
  /** Saves it. When it throws, the form stays open and says why, on the inputs the error names. */
  onSubmit: (body: B, details: SubmitDetails<V>) => unknown;
  /** Shows a Cancel button. Asks first when something was typed, also for the X and Escape of a window around the form. */
  onCancel?: (() => void) | undefined;
  /** Fills in other values when one changes: gets the change, answers the change to make. */
  derive?: ((patch: Partial<V>, values: V) => Partial<V>) | undefined;

  /** Told the values when the form opens and after every change, for something drawn beside the form, such as a preview. */
  onValuesChange?: ((values: V) => void) | undefined;

  columns?: 1 | 2 | 3 | undefined;
  submitLabel?: Dynamic<string, V> | undefined;
  /** 'danger' turns the save button red, for something that cannot be taken back. */
  submitVariant?: 'primary' | 'danger' | undefined;
  /**
   * The buttons at the end. 'inline' (the default) puts Cancel and Save on the right, 'bar' is the full-width bar that stays
   * in view, and a function draws your own. `false` shows none, for a dialog that has its own button with `form={id}`.
   */
  actions?: 'inline' | 'bar' | false | ((tools: FormTools<V>) => ReactNode) | undefined;
  /** Everything can be read but not changed. */
  readOnly?: boolean | undefined;
  /** A message above the inputs. */
  notice?: ReactNode;
  /** Anything else, under the inputs: line editors, totals. */
  children?: ((tools: FormTools<V>) => ReactNode) | undefined;
  id?: string | undefined;
  className?: string | undefined;
  bodyClassName?: string | undefined;
}

/**
 * A whole form from a list of inputs. It holds the values, checks them, shows errors in the person's language, stops a double
 * save and asks before throwing typed work away. How to use it: docs/reusable-form.md.
 */
export function Form<V extends object, B = RequestBody>({
  initialValues,
  fields,
  sections,
  schema,
  toBody,
  onSubmit,
  onCancel,
  derive,
  onValuesChange,
  columns = 2,
  submitLabel,
  submitVariant = 'primary',
  actions = 'inline',
  readOnly = false,
  notice,
  children,
  id,
  className,
  bodyClassName,
}: FormProps<V, B>) {
  const words = useUiText().form;
  const runtime = useFormRuntime();
  const autoId = useId();
  const formId = id ?? autoId;
  const root = useRef<HTMLFormElement>(null);

  const [initial] = useState(initialValues);
  const [values, setValues] = useState(initialValues);
  const [problems, setProblems] = useState<Record<string, FieldProblem>>({});
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  const [busy, setBusy] = useState(false);
  const [askDiscard, setAskDiscard] = useState(false);
  /** Goes up on every refused submit, to move the cursor to the first input that needs attention. */
  const [refusals, setRefusals] = useState(0);
  const sending = useRef(false);

  const allFields = [...(fields ?? []), ...(sections ?? []).filter((s) => !s.show || s.show(values)).flatMap((s) => s.fields)];
  const visible = allFields.filter((f) => !f.show || f.show(values));
  const changed = (Object.keys(values) as (keyof V & string)[]).filter((name) => !sameValue(values[name], initial[name]));

  const textOf = (problem: FieldProblem) => ('text' in problem ? problem.text : runtime.problemText(problem));
  const errorOf = (path: string) => (problems[path] ? textOf(problems[path]) : undefined);

  function set(change: Partial<V>) {
    const patch: Partial<V> = { ...(derive ? derive(change, values) : change) };
    clearDependants(patch);
    setValues((now) => ({ ...now, ...patch }));
    setFailure(null);
    setProblems((now) => withoutKeys(now, Object.keys(patch)));
  }

  /** A list that depends on a changed value (cities of a state) loses its old choice, and so do lists that depend on it. */
  function clearDependants(patch: Partial<V>) {
    const lists = allFields.filter((f) => f.dependsOn?.length);
    for (let i = 0; i < lists.length; i += 1) {
      for (const field of lists) {
        if (field.name in patch || !field.dependsOn?.some((parent) => parent in patch)) continue;
        patch[field.name] = (Array.isArray(values[field.name]) ? [] : '') as V[keyof V & string];
      }
    }
  }

  function refuse(found: Record<string, FieldProblem>) {
    setProblems(found);
    setRefusals((n) => n + 1);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    // A form inside a dialog must not submit the form of the page under it.
    event.stopPropagation();
    if (sending.current || readOnly) return;
    setFailure(null);

    const found: Record<string, FieldProblem> = {};
    for (const field of visible) {
      const problem = checkField(field, values);
      if (problem) found[field.name] = problem;
    }
    const body = toBody ? toBody(values) : toRequestBody(allFields, values);
    const parsed = schema?.safeParse(body);
    if (parsed && !parsed.success) {
      for (const issue of parsed.error.issues) found[issue.path.join('.')] ??= runtime.readSchemaIssue(issue);
    }
    if (Object.keys(found).length > 0) {
      refuse(found);
      return;
    }

    setProblems({});
    sending.current = true;
    setBusy(true);
    try {
      await onSubmit(parsed?.success ? parsed.data : (body as B), { values, changed });
    } catch (error) {
      if (error instanceof FormProblem) {
        refuse(Object.fromEntries(Object.entries(error.fields).map(([name, text]) => [name, { text }])));
        return;
      }
      setFailure({ error });
      refuse(runtime.readError(error).fields ?? {});
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  function focusField(name: string) {
    root.current?.querySelector<HTMLElement>(`[data-field="${CSS.escape(name)}"] :is(input, textarea, button):not(:disabled)`)?.focus();
  }

  useEffect(() => {
    const first = visible.find((f) => problems[f.name]);
    if (first) focusField(first.name);
    // Only a refused submit moves the cursor; typing must not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refusals]);

  useEffect(() => {
    onValuesChange?.(values);
    // Only new values count, not a new function from the parent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values]);

  const tools: FormTools<V> = { values, set, errorOf, cancel: requestCancel, busy, dirty: changed.length > 0 };

  const grid = (list: FormFieldConfig<V>[], columnCount: 1 | 2 | 3) => (
    <FormGrid columns={columnCount}>
      {list
        .filter((f) => !f.show || f.show(values))
        .map((field) => (
          <FormFieldRow
            key={field.name}
            field={field}
            values={values}
            id={field.id ?? `${formId}-${field.name}`}
            error={errorOf(field.name)}
            onChange={(next) => set({ [field.name]: next } as unknown as Partial<V>)}
          />
        ))}
    </FormGrid>
  );

  function requestCancel() {
    if (busy) return;
    if (changed.length > 0) setAskDiscard(true);
    else onCancel?.();
  }
  useWindowClose(onCancel && requestCancel);

  const cancel = onCancel ? (
    <Button type="button" variant="secondary" disabled={busy} onClick={requestCancel}>
      {words.cancel}
    </Button>
  ) : null;
  const save = (
    <Button type="submit" variant={submitVariant} loading={busy}>
      {resolveDynamic(submitLabel, values) ?? words.save}
    </Button>
  );

  return (
    <form ref={root} id={formId} noValidate className={cn('flex flex-col gap-6', className)} onSubmit={(e) => void submit(e)}>
      <fieldset disabled={busy || readOnly} className={cn('flex min-w-0 flex-col gap-6', bodyClassName)}>
        <FormBanner
          message={failure ? runtime.readError(failure.error).message : undefined}
          problems={problems}
          labels={visible}
          textOf={textOf}
          onPick={focusField}
        />
        {notice}
        {fields?.length ? grid(fields, columns) : null}
        {sections?.length ? (
          <div>
            {sections
              .filter((s) => !s.show || s.show(values))
              .map((section) => (
                <FormSection key={section.title} title={section.title} description={section.description}>
                  {section.fields.length > 0 ? grid(section.fields, section.columns ?? columns) : null}
                  {section.content?.(tools)}
                </FormSection>
              ))}
          </div>
        ) : null}
        {children?.(tools)}
      </fieldset>

      {typeof actions === 'function' ? actions(tools) : null}
      {actions === 'inline' && !readOnly ? (
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {cancel}
          {save}
        </div>
      ) : null}
      {actions === 'bar' && !readOnly ? <FormActions className="-mx-4 -mb-4 sm:-mx-6" start={cancel} end={save} /> : null}

      <ConfirmDialog
        open={askDiscard}
        onOpenChange={setAskDiscard}
        title={words.discardTitle}
        description={words.discardBody}
        confirmLabel={words.discard}
        tone="danger"
        onConfirm={() => {
          setAskDiscard(false);
          onCancel?.();
        }}
      />
    </form>
  );
}

function withoutKeys(problems: Record<string, FieldProblem>, names: string[]): Record<string, FieldProblem> {
  return Object.fromEntries(Object.entries(problems).filter(([path]) => !names.some((name) => path === name || path.startsWith(`${name}.`))));
}

interface FormBannerProps {
  message: string | undefined;
  problems: Record<string, FieldProblem>;
  labels: { name: string; label: string }[];
  textOf: (problem: FieldProblem) => string;
  onPick: (name: string) => void;
}

/** What went wrong, above the inputs: each input to fix by name (press it to go there), and anything that belongs to no input. */
function FormBanner({ message, problems, labels, textOf, onPick }: FormBannerProps) {
  const words = useUiText().form;
  const paths = Object.keys(problems);
  if (!message && paths.length === 0) return null;
  const toFix = labels.filter((field) => problems[field.name]);
  // Problems inside a list ("lines.0.rate") are shown on their line, so only a top-level one with no input is spelled out here.
  const others = paths.filter((path) => !path.includes('.') && !toFix.some((field) => field.name === path)).map((path) => textOf(problems[path] as FieldProblem));
  return (
    <Alert
      tone="danger"
      title={message ?? words.checkFields}
      description={
        toFix.length + others.length > 0 ? (
          <span className="flex flex-wrap gap-x-3 gap-y-1">
            {toFix.map((field) => (
              <button key={field.name} type="button" className="font-medium text-danger underline underline-offset-2" onClick={() => onPick(field.name)}>
                {field.label}
              </button>
            ))}
            {[...new Set(others)].map((text) => (
              <span key={text}>{text}</span>
            ))}
          </span>
        ) : undefined
      }
    />
  );
}
