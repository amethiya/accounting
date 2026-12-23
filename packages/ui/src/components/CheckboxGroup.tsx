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
  className?: string | undefined;
  'aria-label': string;
  'aria-describedby'?: string | undefined;
}

/** Tick boxes for several choices that are all worth seeing at once. For a long list, use `MultiSelect`. */
export function CheckboxGroup({ options, value, onValueChange, disabled = false, className, ...aria }: CheckboxGroupProps) {
  return (
    <div role="group" className={cn('flex flex-col gap-2', className)} {...aria}>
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
