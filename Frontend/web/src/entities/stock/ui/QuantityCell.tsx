import { formatQuantity, isNegativeQuantity } from '../../../shared/lib/quantity.js';
import { cn } from '../../../shared/ui/index.js';

export interface QuantityCellProps {
  /** A NUMERIC(18,4) decimal string. */
  value: string;
  /** Unit code shown after the number, e.g. "KG". */
  unit?: string | undefined;
  className?: string | undefined;
}

/** A quantity, right-aligned and tabular, from the decimal string. A negative balance reads in the danger tone (and with its minus sign, never colour alone). */
export function QuantityCell({ value, unit, className }: QuantityCellProps) {
  return (
    <span className={cn('tabular-nums', isNegativeQuantity(value) && 'text-danger', className)}>
      {formatQuantity(value)}
      {unit ? <span className="ml-1 text-xs text-text-subtle">{unit}</span> : null}
    </span>
  );
}
