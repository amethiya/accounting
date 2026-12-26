import type { TradingItemView } from '@books/shared';
import { useEffect, useState } from 'react';

import { AssignBar } from './AssignBar.js';
import { useTradingLines } from './useTradingLines.js';
import { assignTradingItems, listTradingItems } from '../../shared/api/trading-accounts.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useTradingAccountsTranslation } from '../../shared/i18n/index.js';
import { RecordTable, Select, col } from '../../shared/ui/index.js';

/** `/trading-accounts/items`: which line of business each item belongs to. */
export function TradingItemsPage() {
  const { t } = useTradingAccountsTranslation();
  const canEdit = usePermission('accounting.edit');
  const lines = useTradingLines();
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['account'] });
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined, account: list.filters.account };
  const query = useModuleQuery(['trading-accounts', 'items', params], (signal) => listTradingItems(params, signal));
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  // Rows that left the screen must not be changed by accident.
  useEffect(() => setSelected(new Set()), [list.page, list.pageSize, list.search, list.filters.account]);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-muted">{t('tradingAccounts:assign.itemsHint')}</p>
      <RecordTable<TradingItemView>
        tableId="trading-accounts.items"
        query={query}
        list={list}
        what={t('tradingAccounts:item.what')}
        searchPlaceholder={t('tradingAccounts:item.search')}
        emptyTitle={t('tradingAccounts:item.empty')}
        toolbarStart={
          <Select
            aria-label={t('tradingAccounts:assign.show')}
            className="w-56"
            value={list.filters.account ?? 'all'}
            onValueChange={(v) => list.setFilter('account', v === 'all' ? null : v)}
            options={[
              { value: 'all', label: t('tradingAccounts:assign.all') },
              { value: 'none', label: t('tradingAccounts:assign.none') },
              ...(lines.data?.data ?? []).map((l) => ({ value: l.id, label: l.name })),
            ]}
          />
        }
        notice={canEdit ? <AssignBar selected={selected} assign={assignTradingItems} onDone={() => setSelected(new Set())} /> : undefined}
        {...(canEdit
          ? { selection: { selectedIds: selected, onSelectedIdsChange: setSelected, getRowLabel: (r: TradingItemView) => t('tradingAccounts:assign.selectRow', { name: r.name }), selectAllLabel: t('tradingAccounts:assign.selectAll') } }
          : {})}
        columns={[
          col('name', t('tradingAccounts:item.name'), (r) => <span className="font-medium">{r.name}</span>, { mobile: 'title' }),
          col('code', t('tradingAccounts:item.code'), (r) => r.code ?? '—', { mobile: 'subtitle' }),
          col('type', t('tradingAccounts:item.type'), (r) => t(`tradingAccounts:item.${r.itemType}`)),
          col('line', t('tradingAccounts:line.one'), (r) => r.account?.name ?? t('tradingAccounts:assign.none')),
        ]}
      />
    </div>
  );
}
