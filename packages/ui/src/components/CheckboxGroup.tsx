import { Checkbox } from './Checkbox.js';
import { cn } from '../lib/cn.js';

export interface CheckboxGroupOption {
  value: string;
  label: string;
  description?: string | undefined;
  disabled?: boolean | undefined;
}

export interface CheckboxGroupProps {
  options: CheckboxGroupOption[];
  value: readonly string[];
  onValueChange: (value: string[]) => void;
  id?: string | undefined;
  disabled?: boolean | undefined;
  /** How many side by side from the medium width up. */
  columns?: number | undefined;
  className?: string | undefined;
  'aria-label': string;
  'aria-describedby'?: string | undefined;
}

/** Tick boxes for several choices that are all worth seeing at once. For a long list, use `MultiSelect`. */
export function CheckboxGroup({ options, value, onValueChange, disabled = false, columns = 1, className, ...aria }: CheckboxGroupProps) {
  return (
    <div role="group" className={cn('grid grid-cols-1 gap-2', columns === 2 && 'md:grid-cols-2', columns >= 3 && 'sm:grid-cols-2 lg:grid-cols-3', className)} {...aria}>
      {options.map((option) => (
        <Checkbox
          key={option.value}
          label={option.label}
          hint={option.description}
          checked={value.includes(option.value)}
          disabled={disabled || option.disabled === true}
          onChange={(e) => onValueChange(e.target.checked ? [...value, option.value] : value.filter((v) => v !== option.value))}
        />
      ))}
    </div>
  );
}
