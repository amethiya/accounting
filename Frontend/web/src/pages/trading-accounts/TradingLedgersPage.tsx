import type { TradingLedgerView } from '@books/shared';
import { useState } from 'react';

import { AssignBar } from './AssignBar.js';
import { assignTradingLedgers, listTradingLedgers } from '../../shared/api/trading-accounts.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useTradingAccountsTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, PlainTable, col } from '../../shared/ui/index.js';

/** `/trading-accounts/ledgers`: accounts that belong wholly to one line of business. */
export function TradingLedgersPage() {
  const { t } = useTradingAccountsTranslation();
  const canEdit = usePermission('accounting.edit');
  const query = useModuleQuery(['trading-accounts', 'ledgers'], listTradingLedgers);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('tradingAccounts:ledger.what')} />;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-muted">{t('tradingAccounts:assign.ledgersHint')}</p>
      <PlainTable<TradingLedgerView>
        tableId="trading-accounts.ledgers"
        rows={query.data?.data ?? []}
        loading={query.isLoading}
        emptyTitle={t('tradingAccounts:ledger.empty')}
        notice={canEdit ? <AssignBar selected={selected} assign={assignTradingLedgers} onDone={() => setSelected(new Set())} /> : undefined}
        {...(canEdit
          ? { selection: { selectedIds: selected, onSelectedIdsChange: setSelected, getRowLabel: (r: TradingLedgerView) => t('tradingAccounts:assign.selectRow', { name: r.name }), selectAllLabel: t('tradingAccounts:assign.selectAll') } }
          : {})}
        columns={[
          col('name', t('tradingAccounts:ledger.name'), (r) => <span className="font-medium">{r.name}</span>, { mobile: 'title' }),
          col('section', t('tradingAccounts:ledger.section'), (r) => t(`tradingAccounts:section.${r.section}`), { mobile: 'subtitle' }),
          col('line', t('tradingAccounts:line.one'), (r) => r.account?.name ?? t('tradingAccounts:assign.none')),
        ]}
      />
    </div>
  );
}
