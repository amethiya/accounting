import type { BalanceSheetResponse } from '@books/shared';
import { Check } from 'lucide-react';

import { StatementSide } from './StatementSide.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { Alert, StatusChip } from '../../../shared/ui/index.js';

export interface BalanceSheetStatementProps {
  data: BalanceSheetResponse;
  toggled: ReadonlySet<string>;
  expandAll: boolean;
  onToggle: (groupId: string) => void;
}

/**
 * Balance Sheet (T-1722 D5): Liabilities | Assets side by side from 900 px up, stacked below. With a
 * comparison date each side gets two columns. The Profit & Loss A/c block (previous years, current period),
 * the opening-difference row (with its help) and the closing stock row all come from the server as rows.
 */
export function BalanceSheetStatement({ data, toggled, expandAll, onToggle }: BalanceSheetStatementProps) {
  const { t } = useAppTranslation('reports');
  const headers = data.columns.map((c, i) => (data.columns.length > 1 ? `${i === 0 ? t('balanceSheet.col.asOn') : t('balanceSheet.col.compare')} ${formatDate(c.dateTo)}` : t('pnl.col.amount')));
  const primary = data.columns[0];
  const asOf = primary?.dateTo ?? data.meta.asOf ?? '';
  const ledgerSearch = primary ? `?dateFrom=${primary.dateFrom}&dateTo=${primary.dateTo}` : '';
  const common = {
    headers,
    toggled,
    expandAll,
    onToggle,
    ledgerSearch,
    stockAsOf: asOf,
    helpFor: { rowId: 'opening-difference', text: t('balanceSheet.openingDifferenceHelp') },
  };
  const grid = data.columns.length > 1 ? 'grid grid-cols-1 items-start gap-4' : 'grid grid-cols-1 items-start gap-4 min-[900px]:grid-cols-2';

  return (
    <div className="flex flex-col gap-4" data-testid="balance-sheet">
      {!data.balanced ? <Alert tone="danger" title={t('balanceSheet.unbalanced')} /> : null}
      <div className={grid}>
        <StatementSide {...common} title={t('balanceSheet.liabilities')} rows={data.liabilities} total={data.totals.liabilities} totalLabel={t('balanceSheet.totalLiabilities')} />
        <StatementSide {...common} title={t('balanceSheet.assets')} rows={data.assets} total={data.totals.assets} totalLabel={t('balanceSheet.totalAssets')} />
      </div>
      {data.balanced ? (
        <div>
          <StatusChip tone="success" dot={false} data-testid="bs-balanced">
            <Check aria-hidden="true" className="h-3.5 w-3.5" />
            {t('balanceSheet.balanced')}
          </StatusChip>
        </div>
      ) : null}
    </div>
  );
}
