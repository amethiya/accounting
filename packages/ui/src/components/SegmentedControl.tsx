import { useId } from 'react';

import { cn } from '../lib/cn.js';

export interface SegmentedControlOption {
  value: string;
  label: string;
}

export interface SegmentedControlProps {
  options: SegmentedControlOption[];
  value: string;
  onValueChange: (value: string) => void;
  name?: string;
  id?: string;
  /** Turns every choice off. */
  disabled?: boolean;
  'aria-label': string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  className?: string;
}

/**
 * A compact single-choice control (All / Active / Inactive, and similar).
 * Native radio inputs, visually hidden, so `role="radiogroup"` semantics and
 * arrow-key navigation between options come from the browser for free. The group never
 * outgrows its container: when longer translated labels do not fit, options wrap to a new row.
 */
export function SegmentedControl({
  options,
  value,
  onValueChange,
  name,
  id,
  disabled = false,
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedby,
  className,
}: SegmentedControlProps) {
  const generatedName = useId();
  const groupName = name ?? generatedName;

  return (
    <div
      id={id}
      role="radiogroup"
      aria-label={ariaLabel}
      aria-invalid={ariaInvalid}
      aria-describedby={ariaDescribedby}
      className={cn(
        'inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-md border border-border bg-surface-muted p-0.5',
        className,
      )}
    >
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <label
            key={option.value}
            className={cn(
              'relative flex cursor-pointer items-center whitespace-nowrap rounded-sm px-3 py-1 text-sm font-medium transition-colors',
              checked ? 'bg-primary text-primary-foreground shadow-sm' : 'text-text-muted hover:text-text',
              disabled && 'cursor-not-allowed opacity-50',
            )}
          >
            <input
              type="radio"
              name={groupName}
              value={option.value}
              checked={checked}
              disabled={disabled}
              onChange={() => onValueChange(option.value)}
              className={cn(
                'absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-sm',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              )}
            />
            {option.label}
          </label>
        );
      })}
    </div>
  );
}
