import { useAppTranslation } from '../../../shared/i18n/index.js';
import { absMoney, formatMoney } from '../../../shared/lib/money.js';
import { cn } from '../../../shared/ui/index.js';
import { isNegativeMoney, isZeroMoney } from '../model/statementModel.js';

export interface StatementResultProps {
  /** `gross` for the trading account, `net` for the Profit & Loss account. */
  kind: 'gross' | 'net';
  headers: readonly string[];
  /** Signed, positive = profit. */
  amounts: readonly string[];
  testId: string;
}

/**
 * The Gross profit / loss or Net profit / loss line (T-1722 D4). The word Profit or Loss is always
 * written, and colour (`success` / `danger` tokens) only reinforces it. The headline is decided by the
 * last column (the whole period); in monthly mode each month's own figure is coloured by its own sign.
 */
export function StatementResult({ kind, headers, amounts, testId }: StatementResultProps) {
  const { t } = useAppTranslation('reports');
  const whole = amounts[amounts.length - 1] ?? '0.00';
  const loss = isNegativeMoney(whole);
  const zero = isZeroMoney(whole);
  const label = t(`pnl.result.${kind}${zero ? 'Nil' : loss ? 'Loss' : 'Profit'}`);
  const tone = zero ? 'border-border bg-surface-muted text-text' : loss ? 'border-danger bg-danger-subtle text-danger' : 'border-success bg-success-subtle text-success';
  return (
    <div className={cn('overflow-auto rounded-lg border-2 px-3 py-2', tone)} data-testid={testId}>
      <div className="flex min-w-max items-center justify-between gap-6 font-semibold">
        <span>{label}</span>
        <span className="flex gap-6 tabular-nums">
          {headers.map((h, i) => {
            const v = amounts[i] ?? '0.00';
            const cellLoss = isNegativeMoney(v);
            return (
              <span key={h} className="flex min-w-28 flex-col items-end">
                {headers.length > 1 ? <span className="text-xs font-medium uppercase tracking-wide opacity-80">{h}</span> : null}
                <span className={cn(headers.length > 1 && !zero && (cellLoss ? 'text-danger' : isZeroMoney(v) ? '' : 'text-success'))}>
                  {formatMoney(absMoney(v))}
                  {headers.length > 1 && cellLoss ? ` ${t('pnl.result.lossShort')}` : ''}
                </span>
              </span>
            );
          })}
        </span>
      </div>
    </div>
  );
}
