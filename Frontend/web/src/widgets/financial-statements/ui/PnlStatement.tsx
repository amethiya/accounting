import type { ProfitAndLossResponse } from '@books/shared';

import { StatementResult } from './StatementResult.js';
import { StatementSide } from './StatementSide.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { monthLabel } from '../model/statementModel.js';

export interface PnlStatementProps {
  data: ProfitAndLossResponse;
  toggled: ReadonlySet<string>;
  expandAll: boolean;
  onToggle: (groupId: string) => void;
}

/**
 * Profit & Loss (T-1722 D4): the Trading account, then the Profit & Loss account, each as Debit | Credit
 * side by side from 900 px up (stacked below, debit first). Monthly mode needs width for its month columns,
 * so the two sides stack and each scrolls sideways with its first column pinned.
 */
export function PnlStatement({ data, toggled, expandAll, onToggle }: PnlStatementProps) {
  const { t, i18n } = useAppTranslation('reports');
  const monthly = data.columns.length > 1;
  const headers = data.columns.map((c) => (c.key === 'total' ? t('pnl.col.total') : (monthLabel(c.key, i18n.language) ?? c.key)));
  const amountHeaders = monthly ? headers : [t('pnl.col.amount')];
  const ledgerSearch = `?dateFrom=${data.range.dateFrom}&dateTo=${data.range.dateTo}`;
  const common = { headers: amountHeaders, toggled, expandAll, onToggle, ledgerSearch, stockAsOf: data.range.dateTo };
  const grid = monthly ? 'grid grid-cols-1 items-start gap-4' : 'grid grid-cols-1 items-start gap-4 min-[900px]:grid-cols-2';

  return (
    <div className="flex flex-col gap-6" data-testid="pnl-statement">
      <section aria-labelledby="pnl-trading" className="flex flex-col gap-3">
        <h3 id="pnl-trading" className="text-base font-semibold text-text">
          {t('pnl.trading')}
        </h3>
        <div className={grid}>
          <StatementSide {...common} title={t('pnl.debitSide')} rows={data.trading.debit} total={data.trading.debitTotal} totalLabel={t('pnl.total')} />
          <StatementSide {...common} title={t('pnl.creditSide')} rows={data.trading.credit} total={data.trading.creditTotal} totalLabel={t('pnl.total')} />
        </div>
        <StatementResult kind="gross" headers={amountHeaders} amounts={data.grossProfit} testId="pnl-gross" />
      </section>
      <section aria-labelledby="pnl-profit-loss" className="flex flex-col gap-3">
        <h3 id="pnl-profit-loss" className="text-base font-semibold text-text">
          {t('pnl.profitLoss')}
        </h3>
        <div className={grid}>
          <StatementSide {...common} title={t('pnl.debitSide')} rows={data.pnl.debit} total={data.pnl.debitTotal} totalLabel={t('pnl.total')} />
          <StatementSide {...common} title={t('pnl.creditSide')} rows={data.pnl.credit} total={data.pnl.creditTotal} totalLabel={t('pnl.total')} />
        </div>
        <StatementResult kind="net" headers={amountHeaders} amounts={data.netProfit} testId="pnl-net" />
      </section>
      <p className="text-xs text-text-muted">{t('pnl.fyNote', { fy: data.range.fyLabel, from: formatDate(data.range.dateFrom), to: formatDate(data.range.dateTo) })}</p>
    </div>
  );
}
