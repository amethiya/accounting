import { forwardRef, useCallback, useEffect, useId, useRef } from "react";
import type { InputHTMLAttributes, ReactNode, Ref } from "react";

import { cn } from "../lib/cn.js";

export interface CheckboxProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type"
> {
  /** Mixed state (some, not all). Purely visual: `checked` still drives the value. */
  indeterminate?: boolean;
  /** Visible label. Without one, callers must pass `aria-label` or `aria-labelledby`. */
  label?: ReactNode;
  /** Secondary text under the label, wired to `aria-describedby`. */
  hint?: ReactNode;
}

/**
 * A native `<input type="checkbox">` (keyboard and screen-reader behaviour for
 * free) tinted with the `primary` token via `accent-color`. The hit area is
 * padded to a comfortable touch size without growing the visual box.
 */
export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  (
    { className, indeterminate = false, label, hint, id, disabled, ...props },
    forwardedRef,
  ) => {
    const innerRef = useRef<HTMLInputElement | null>(null);
    const autoId = useId();
    const inputId = id ?? autoId;
    const hintId = hint ? `${inputId}-hint` : undefined;

    const setRefs = useCallback(
      (node: HTMLInputElement | null) => {
        innerRef.current = node;
        if (typeof forwardedRef === "function") forwardedRef(node);
        else if (forwardedRef)
          (
            forwardedRef as Ref<HTMLInputElement> & { current: unknown }
          ).current = node;
      },
      [forwardedRef],
    );

    useEffect(() => {
      if (innerRef.current) innerRef.current.indeterminate = indeterminate;
    }, [indeterminate, props.checked]);

    const input = (
      <input
        {...props}
        ref={setRefs}
        id={inputId}
        type="checkbox"
        disabled={disabled}
        aria-checked={indeterminate ? "mixed" : undefined}
        aria-describedby={cn(props["aria-describedby"], hintId) || undefined}
        className={cn(
          "h-4 w-4 shrink-0 cursor-pointer rounded-sm border border-border-strong bg-surface accent-primary",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          "aria-invalid:border-danger",
          "disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
      />
    );

    if (!label) return input;

    return (
      <div className="flex items-start gap-2">
        <span className="mt-0.5 inline-flex">{input}</span>
        <div className="flex flex-col">
          <label
            htmlFor={inputId}
            className={cn(
              "text-sm text-text",
              disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
            )}
          >
            {label}
          </label>
          {hint ? (
            <span id={hintId} className="text-xs text-text-muted">
              {hint}
            </span>
          ) : null}
        </div>
      </div>
    );
  },
);
Checkbox.displayName = "Checkbox";
