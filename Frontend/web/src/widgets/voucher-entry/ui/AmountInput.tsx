import { INPUT_CLASSES, cn } from '@books/ui';
import type { KeyboardEvent } from 'react';

import { sanitizeAmountInput, settleAmount } from '../model/entryForm.js';

export interface AmountInputProps {
  id: string;
  value: string;
  onValueChange: (value: string) => void;
  /** `=` pressed in an empty cell: fill the amount that balances the entry. */
  onFillBalance: () => void;
  'aria-label': string;
  'aria-invalid'?: boolean | undefined;
  'aria-describedby'?: string | undefined;
  disabled?: boolean | undefined;
}

/**
 * A compact money cell for the entry grid: text in, canonical two-decimal text out, never a
 * number. Typing keeps digits and one point (two decimals at most); leaving the cell settles
 * `12.5` to `12.50`; `=` in an empty cell asks the grid to fill the balancing amount.
 */
export function AmountInput({ id, value, onValueChange, onFillBalance, disabled, ...aria }: AmountInputProps) {
  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === '=' && value === '') {
      event.preventDefault();
      onFillBalance();
    }
  }

  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={value}
      disabled={disabled}
      onChange={(event) => onValueChange(sanitizeAmountInput(event.target.value))}
      onBlur={() => {
        const settled = settleAmount(value);
        if (settled !== value) onValueChange(settled);
      }}
      onFocus={(event) => event.target.select()}
      onKeyDown={handleKeyDown}
      aria-label={aria['aria-label']}
      aria-invalid={aria['aria-invalid']}
      aria-describedby={aria['aria-describedby']}
      className={cn(INPUT_CLASSES, 'h-8 px-2 py-1 text-right text-sm tabular-nums')}
    />
  );
}
