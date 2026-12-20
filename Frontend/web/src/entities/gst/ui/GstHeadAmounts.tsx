import { formatMoney } from '../../../shared/lib/money.js';
import { cn } from '../../../shared/ui/index.js';

export interface GstHeadAmountsProps {
  igst: string;
  cgst: string;
  sgst: string;
  cess: string;
  className?: string;
}

/** The four tax heads side by side. Head names are statutory terms and are never translated. Amounts are decimal strings. */
export function GstHeadAmounts({ igst, cgst, sgst, cess, className }: GstHeadAmountsProps) {
  const heads: Array<[string, string]> = [
    ['IGST', igst],
    ['CGST', cgst],
    ['SGST', sgst],
    ['Cess', cess],
  ];
  return (
    <dl className={cn('grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4', className)}>
      {heads.map(([name, amount]) => (
        <div key={name} className="min-w-0">
          <dt className="text-xs font-medium text-text-muted">{name}</dt>
          <dd className="truncate text-right tabular-nums text-text">{formatMoney(amount)}</dd>
        </div>
      ))}
    </dl>
  );
}
