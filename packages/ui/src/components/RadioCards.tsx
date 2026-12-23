import { useId } from 'react';

import { cn } from '../lib/cn.js';

const MD_COLS = {
  1: 'md:grid-cols-1',
  2: 'md:grid-cols-2',
  3: 'md:grid-cols-3',
  4: 'md:grid-cols-4',
} as const;

export interface RadioCardOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface RadioCardsProps {
  options: RadioCardOption[];
  value: string | null;
  onValueChange: (value: string) => void;
  name?: string;
  id?: string;
  /** Turns every choice off. */
  disabled?: boolean;
  'aria-label': string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  className?: string;
  /** Column count from `md` upward; stacks to one column below it. Defaults to the option count (max 4). */
  columns?: number;
}

/**
 * A card-style single choice (Dr/Cr, Goods/Service, HSN/SAC, Customer/Supplier/Both).
 * Native radio inputs give `role="radiogroup"` semantics for free.
 */
export function RadioCards({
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
  columns,
}: RadioCardsProps) {
  const generatedName = useId();
  const groupName = name ?? generatedName;
  const cols = Math.min(columns ?? options.length, 4) as 1 | 2 | 3 | 4;

  return (
    <div
      id={id}
      role="radiogroup"
      aria-label={ariaLabel}
      aria-invalid={ariaInvalid}
      aria-describedby={ariaDescribedby}
      className={cn('grid grid-cols-1 gap-2', MD_COLS[cols], className)}
    >
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <label
            key={option.value}
            className={cn(
              'relative flex cursor-pointer flex-col gap-0.5 rounded-md border p-3 text-sm transition-colors',
              checked
                ? 'border-primary bg-primary-subtle text-text'
                : 'border-border-strong bg-surface text-text hover:bg-surface-muted',
              (disabled || option.disabled) && 'cursor-not-allowed opacity-50',
            )}
          >
            <input
              type="radio"
              name={groupName}
              value={option.value}
              checked={checked}
              disabled={disabled || option.disabled}
              onChange={() => onValueChange(option.value)}
              className={cn(
                'absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-md',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              )}
            />
            <span className="font-medium">{option.label}</span>
            {option.description ? (
              <span className="text-text-muted">{option.description}</span>
            ) : null}
          </label>
        );
      })}
    </div>
  );
}
