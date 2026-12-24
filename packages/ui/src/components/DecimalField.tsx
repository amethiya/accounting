import { forwardRef, useEffect, useState } from 'react';

import { INPUT_CLASSES } from './Input.js';
import { cn } from '../lib/cn.js';
import { formatMoney, formatPercent, formatQuantity, formatRate, normalizeDecimalInput } from '../lib/money.js';

/**
 * Backs every amount input (money, rate, quantity, percent). Text in, text out, never a JavaScript number: the person
 * types freely and the value is tidied on leaving the field (`moneyString` / `rateString` shape).
 */
export interface DecimalFieldProps {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  /** Maximum decimal places `normalizeDecimalInput` accepts (2 for money, 4 for rate/quantity). */
  maxDp: number;
  /** Pads the fraction to exactly this many digits on blur (money: 2). Omit to leave the decimal count as normalised (rate/quantity: up to 4). */
  padTo?: number;
  /** A leading adornment, e.g. "₹" for money/rate. Quantity has none. */
  prefix?: string;
  /** A trailing adornment, e.g. "%". */
  suffix?: string;
  /** Formats the *canonical* value for the live preview shown under the field. `null` hides the preview (e.g. the value doesn't parse yet). */
  preview: (canonical: string) => string | null;
  id?: string;
  name?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  'aria-required'?: boolean;
  'aria-label'?: string;
}

/** Strips anything that can't be part of a signed decimal as the user types, without fully validating — full normalisation happens on blur. */
function sanitizeTyping(raw: string): string {
  return raw.replace(/[^0-9.,\-\s]/g, '');
}

export const DecimalField = forwardRef<HTMLInputElement, DecimalFieldProps>(
  (
    {
      value,
      onChange,
      onBlur,
      maxDp,
      padTo,
      prefix,
      suffix,
      preview,
      id,
      name,
      placeholder,
      disabled,
      className,
      'aria-invalid': ariaInvalid,
      'aria-describedby': ariaDescribedby,
      'aria-required': ariaRequired,
      'aria-label': ariaLabel,
    },
    ref,
  ) => {
    const [displayValue, setDisplayValue] = useState(value);

    // Stay in sync when the form resets the value from outside (loading an existing record, Discard changes).
    useEffect(() => {
      setDisplayValue(value);
    }, [value]);

    // A blank is not a zero: it keeps the line's height, so the form does not jump, but shows no figure.
    const previewText = value.trim() === '' ? '\u00a0' : preview(value);

    function handleChange(next: string) {
      const sanitized = sanitizeTyping(next);
      setDisplayValue(sanitized);
      onChange(sanitized);
    }

    function handleBlur() {
      const normalized = normalizeDecimalInput(displayValue, maxDp);
      if (normalized !== null) {
        const finalValue = padTo === undefined ? normalized : padFraction(normalized, padTo);
        setDisplayValue(finalValue);
        onChange(finalValue);
      }
      onBlur?.();
    }

    return (
      <div className="flex flex-col gap-1">
        <div className="relative">
          {prefix ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
            >
              {prefix}
            </span>
          ) : null}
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
            className={cn(INPUT_CLASSES, 'text-right tabular-nums', prefix ? 'pl-7' : undefined, suffix ? 'pr-8' : undefined, className)}
          />
          {suffix ? (
            <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-muted">
              {suffix}
            </span>
          ) : null}
        </div>
        {previewText ? <p className="text-right text-sm text-text-subtle">{previewText}</p> : null}
      </div>
    );
  },
);
DecimalField.displayName = 'DecimalField';

/** Pads a canonical decimal string's fraction to exactly `dp` digits (never below). Money only. */
function padFraction(canonical: string, dp: number): string {
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(canonical);
  if (!match) {
    return canonical;
  }
  const [, sign, integerPart, fractionPart] = match;
  const padded = (fractionPart ?? '').padEnd(dp, '0').slice(0, dp);
  return `${sign ?? ''}${integerPart}.${padded}`;
}

export type MoneyRateFieldProps = Omit<DecimalFieldProps, 'maxDp' | 'padTo' | 'prefix' | 'preview'>;

/** A money amount field: 2 decimals, ₹ prefix, Indian-grouped preview. Accepts exactly what `moneyString` accepts. */
export const MoneyField = forwardRef<HTMLInputElement, MoneyRateFieldProps>((props, ref) => (
  <DecimalField
    ref={ref}
    {...props}
    maxDp={2}
    padTo={2}
    prefix="₹"
    preview={(v) => {
      try {
        return formatMoney(v || '0');
      } catch {
        return null;
      }
    }}
  />
));
MoneyField.displayName = 'MoneyField';

/** A rate field (GST rate, sale/purchase rate): up to 4 decimals, ₹ prefix, Indian-grouped preview. Accepts exactly what `rateString` accepts. */
export const RateField = forwardRef<HTMLInputElement, MoneyRateFieldProps>((props, ref) => (
  <DecimalField
    ref={ref}
    {...props}
    maxDp={4}
    prefix="₹"
    preview={(v) => {
      try {
        return formatRate(v || '0');
      } catch {
        return null;
      }
    }}
  />
));
RateField.displayName = 'RateField';

/** A quantity field (stock, reorder level): up to 4 decimals, no prefix, Indian-grouped preview. Accepts exactly what `rateString` accepts. */
export const QuantityField = forwardRef<HTMLInputElement, MoneyRateFieldProps>((props, ref) => (
  <DecimalField
    ref={ref}
    {...props}
    maxDp={4}
    preview={(v) => {
      try {
        return formatQuantity(v || '0');
      } catch {
        return null;
      }
    }}
  />
));
QuantityField.displayName = 'QuantityField';

/** A percentage (a tax rate): up to 4 decimals and a trailing % sign. */
export const PercentField = forwardRef<HTMLInputElement, MoneyRateFieldProps>((props, ref) => (
  <DecimalField
    ref={ref}
    {...props}
    maxDp={4}
    suffix="%"
    preview={(v) => {
      try {
        return formatPercent(v || '0');
      } catch {
        return null;
      }
    }}
  />
));
PercentField.displayName = 'PercentField';

/** A price in a currency other than rupees: up to 4 decimals and no ₹ sign or preview, because the field's label names the currency. Also right for a plain percentage. */
export const PlainNumberField = forwardRef<HTMLInputElement, MoneyRateFieldProps>((props, ref) => (
  <DecimalField ref={ref} {...props} maxDp={4} preview={() => null} />
));
PlainNumberField.displayName = 'PlainNumberField';
