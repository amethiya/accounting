import { useId } from 'react';

import { cn } from '../lib/cn.js';

export interface RadioGroupOption {
  value: string;
  label: string;
  description?: string | undefined;
  disabled?: boolean | undefined;
}

export interface RadioGroupProps {
  options: RadioGroupOption[];
  value: string | null;
  onValueChange: (value: string) => void;
  name?: string | undefined;
  id?: string | undefined;
  disabled?: boolean | undefined;
  /** Side by side instead of one under the other. */
  inline?: boolean | undefined;
  className?: string | undefined;
  'aria-label': string;
  'aria-invalid'?: boolean | undefined;
  'aria-describedby'?: string | undefined;
}

/** Plain radio buttons: one choice from a short list. For choices that need explaining, use `RadioCards`. */
export function RadioGroup({ options, value, onValueChange, name, disabled = false, inline = false, className, ...aria }: RadioGroupProps) {
  const autoName = useId();
  return (
    <div role="radiogroup" className={cn('flex gap-x-5 gap-y-2', inline ? 'min-h-10 flex-wrap items-center' : 'flex-col', className)} {...aria}>
      {options.map((option) => {
        const off = disabled || option.disabled === true;
        return (
          <label key={option.value} className={cn('flex items-start gap-2 text-base text-text', off ? 'cursor-not-allowed opacity-50' : 'cursor-pointer')}>
            <input
              type="radio"
              name={name ?? autoName}
              value={option.value}
              checked={option.value === value}
              disabled={off}
              onChange={() => onValueChange(option.value)}
              className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed"
            />
            <span>
              {option.label}
              {option.description ? <span className="block text-sm text-text-muted">{option.description}</span> : null}
            </span>
          </label>
        );
      })}
    </div>
  );
}
