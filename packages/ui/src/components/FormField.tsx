import { AlertCircle } from 'lucide-react';
import { cloneElement, isValidElement, useId } from 'react';
import type { ReactElement, ReactNode } from 'react';

import { Label } from './Label.js';
import { cn } from '../lib/cn.js';

export interface FormFieldProps {
  label: string;
  /** The single form control to wire up. It receives id, aria-describedby and aria-invalid. */
  children: ReactElement;
  required?: boolean;
  hint?: string;
  error?: string;
  className?: string;
  /** Overrides the id assigned to both the label and the control. */
  id?: string;
}

type ControlProps = {
  id: string;
  'aria-describedby': string | undefined;
  'aria-invalid': true | undefined;
  'aria-required': true | undefined;
};

/**
 * `id`/`aria-*` must land on the actual interactive element, not on
 * whatever wrapper element the caller passed as `children` — every masters
 * form wraps its control in react-hook-form's `<Controller render={...}/>`,
 * which silently drops unknown props (it only reads `name`/`control`/
 * `rules`/`render`/etc.), so cloning straight onto it never reaches the
 * `Input`/`Select`/`Combobox` the `render` callback returns (T-0311 fix
 * round: every masters textbox came back nameless). Detected by duck-typing
 * a `render` function prop, so `packages/ui` still carries no
 * react-hook-form dependency: the wrapped `render` is called as usual, and
 * its returned element gets `controlProps` cloned onto it instead.
 */
function wireControl(children: ReactNode, controlProps: ControlProps): ReactNode {
  if (!isValidElement(children)) {
    return children;
  }
  const childProps = children.props as Record<string, unknown>;
  const innerRender = childProps.render;
  if (typeof innerRender === 'function') {
    const originalRender = innerRender as (...args: unknown[]) => ReactNode;
    return cloneElement(children as ReactElement<Record<string, unknown>>, {
      render: (...args: unknown[]): ReactNode => {
        const rendered = originalRender(...args);
        return isValidElement(rendered)
          ? cloneElement(rendered as ReactElement<Record<string, unknown>>, controlProps)
          : rendered;
      },
    });
  }
  return cloneElement(children as ReactElement<Record<string, unknown>>, controlProps);
}

export function FormField({
  label,
  children,
  required,
  hint,
  error,
  className,
  id,
}: FormFieldProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  // Only reference an id that is actually rendered below (the hint is suppressed once there's an error).
  const hintId = hint && !error ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  const controlProps = {
    id: controlId,
    'aria-describedby': describedBy,
    'aria-invalid': Boolean(error) || undefined,
    'aria-required': required || undefined,
  };

  const control = wireControl(children, controlProps);

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label htmlFor={controlId}>
        {label}
        {required ? (
          <span aria-hidden="true" className="text-danger">
            {' '}
            *
          </span>
        ) : null}
      </Label>
      {control}
      {hint && !error ? (
        <p id={hintId} className="text-sm text-text-subtle">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="flex items-center gap-1 text-sm text-danger">
          <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      ) : null}
    </div>
  );
}
