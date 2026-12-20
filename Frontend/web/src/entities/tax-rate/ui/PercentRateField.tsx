import { forwardRef, useEffect, useState } from 'react';

import { formatPercent, normalizeDecimalInput } from '../../../shared/lib/money.js';
import { INPUT_CLASSES, cn } from '../../../shared/ui/index.js';

/**
 * A rate field styled with a trailing "%" instead of `shared/ui/DecimalField`'s
 * leading "₹" (T-0311 WP-E2's Tax Rates spec: "rate★ (RateField with a %
 * suffix, no ₹)"). Kept local to this entity rather than added to
 * `shared/ui/DecimalField.tsx` — that file is WP-E1's boundary, not
 * WP-E2's, and no other WP-E2 resource needs a % suffix. Same string-in,
 * string-out contract as `DecimalField`: the form value is always the
 * canonical `rateString`, normalised on blur, never `Number()`/`parseFloat()`.
 */
export interface PercentRateFieldProps {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  id?: string;
  name?: string;
  placeholder?: string;
  disabled?: boolean;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  'aria-required'?: boolean;
  'aria-label'?: string;
}

function sanitizeTyping(raw: string): string {
  return raw.replace(/[^0-9.,\-\s]/g, '');
}

export const PercentRateField = forwardRef<HTMLInputElement, PercentRateFieldProps>(
  (
    {
      value,
      onChange,
      onBlur,
      id,
      name,
      placeholder,
      disabled,
      'aria-invalid': ariaInvalid,
      'aria-describedby': ariaDescribedby,
      'aria-required': ariaRequired,
      'aria-label': ariaLabel,
    },
    ref,
  ) => {
    const [displayValue, setDisplayValue] = useState(value);

    useEffect(() => {
      setDisplayValue(value);
    }, [value]);

    let previewText: string | null;
    try {
      previewText = formatPercent(value || '0');
    } catch {
      previewText = null;
    }

    function handleChange(next: string) {
      const sanitized = sanitizeTyping(next);
      setDisplayValue(sanitized);
      onChange(sanitized);
    }

    function handleBlur() {
      const normalized = normalizeDecimalInput(displayValue, 4);
      if (normalized !== null) {
        setDisplayValue(normalized);
        onChange(normalized);
      }
      onBlur?.();
    }

    return (
      <div className="flex flex-col gap-1">
        <div className="relative">
          <input
            ref={ref}
            id={id}
            name={name}
            type="text"
            inputMode="decimal"
            value={displayValue}
            placeholder={placeholder}
            disabled={disabled}
            onChange={(e) => handleChange(e.target.value)}
            onBlur={handleBlur}
            aria-invalid={ariaInvalid}
            aria-describedby={ariaDescribedby}
            aria-required={ariaRequired}
            aria-label={ariaLabel}
            className={cn(INPUT_CLASSES, 'pr-8 text-right tabular-nums')}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-muted"
          >
            %
          </span>
        </div>
        {previewText ? <p className="text-right text-sm text-text-subtle">{previewText}</p> : null}
      </div>
    );
  },
);
PercentRateField.displayName = 'PercentRateField';
