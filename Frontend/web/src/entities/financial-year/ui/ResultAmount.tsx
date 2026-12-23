import { useYearEndTranslation } from '../../../shared/i18n/index.js';
import { absMoney, compareMoney, formatMoney } from '../../../shared/lib/money.js';
import { cn } from '../../../shared/ui/index.js';

export interface ResultAmountProps {
  /** Signed: a profit is positive. */
  netProfit: string;
  className?: string;
}

/** A year's result in words and figures: "Net profit ₹4,25,300.00". The word carries the meaning, never the colour alone. */
export function ResultAmount({ netProfit, className }: ResultAmountProps) {
  const { t } = useYearEndTranslation();
  const sign = compareMoney(netProfit, '0.00');
  if (sign === 0) return <span className={className}>{t('yearEnd:result.nil')}</span>;
  const amount = formatMoney(absMoney(netProfit));
  return (
    <span className={cn('tabular-nums', className)}>
      {sign > 0 ? t('yearEnd:result.profit', { amount }) : t('yearEnd:result.loss', { amount })}
    </span>
  );
}
