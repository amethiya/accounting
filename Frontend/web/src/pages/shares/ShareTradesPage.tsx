import { SHARE_PORTFOLIOS, SHARE_TRADE_KINDS, shareTradeQuery } from '@books/shared';
import type { ReasonBody, ShareTradeView } from '@books/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { TradeForm } from './TradeForm.js';
import { listShareTrades, undoShareTrade } from '../../shared/api/shares.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useSharesTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity, formatRate } from '../../shared/lib/money.js';
import { Button, Can, Drawer, ReasonDialog, RecordTable, VoucherLink, col, toast } from '../../shared/ui/index.js';

/** `/shares/trades`: everything that happened to the holdings, newest first. */
export function ShareTradesPage() {
  const { t } = useSharesTranslation();
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['kind', 'portfolio'] });
  const params = {
    page: list.page,
    pageSize: list.pageSize,
    search: list.search || undefined,
    kind: shareTradeQuery.shape.kind.catch(undefined).parse(list.filters.kind),
    portfolio: shareTradeQuery.shape.portfolio.catch(undefined).parse(list.filters.portfolio),
  };
  const query = useModuleQuery(['shares', 'trades', params], (signal) => listShareTrades(params, signal));
  const [adding, setAdding] = useState(false);
  const [undoing, setUndoing] = useState<ShareTradeView | null>(null);
  const undo = useModuleMutation(({ id, ...body }: ReasonBody & { id: string }) => undoShareTrade(id, body));
  const rate = (r: ShareTradeView) => {
    if (r.kind === 'split') return t('shares:trades.ratio', { from: r.splitFrom, to: r.splitTo });
    if (r.rate === null) return '—';
    return r.sellRate ? `${formatRate(r.rate)} / ${formatRate(r.sellRate)}` : formatRate(r.rate);
  };
  return (
    <>
      <RecordTable<ShareTradeView>
        tableId="shares.trades"
        query={query}
        list={list}
        what={t('shares:trades.what')}
        searchPlaceholder={t('shares:trades.search')}
        emptyTitle={t('shares:trades.emptyTitle')}
        emptyBody={t('shares:trades.emptyBody')}
        filterFields={[
          { name: 'kind', label: t('shares:field.what'), type: 'select', options: SHARE_TRADE_KINDS.map((v) => ({ value: v, label: t(`shares:trade.${v}`) })) },
          { name: 'portfolio', label: t('shares:field.portfolio'), type: 'select', options: SHARE_PORTFOLIOS.map((v) => ({ value: v, label: t(`shares:portfolio.${v}`) })) },
        ]}
        toolbarEnd={
          <Can permission="accounting.approve">
            <Button type="button" onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t('shares:trades.new')}
            </Button>
          </Can>
        }
        columns={[
          col('date', t('shares:field.date'), (r) => formatDate(r.date), { kind: 'date' }),
          col('code', t('shares:field.code'), (r) => r.code),
          col('kind', t('shares:field.what'), (r) => t(`shares:trade.${r.kind}`), { mobile: 'subtitle' }),
          col('scrip', t('shares:field.scrip'), (r) => <span className="font-medium">{r.scrip.name}</span>, { mobile: 'title' }),
          col('portfolio', t('shares:field.portfolio'), (r) => t(`shares:portfolio.${r.portfolio}`)),
          col('quantity', t('shares:field.quantity'), (r) => (r.quantity ? formatQuantity(r.quantity) : '—'), { kind: 'number' }),
          col('rate', t('shares:field.rate'), rate, { kind: 'money' }),
          col('amount', t('shares:field.amount'), (r) => (r.amount ? formatMoney(r.amount) : '—'), { kind: 'money' }),
          col('reference', t('shares:field.reference'), (r) => r.reference ?? '—'),
          col('voucher', t('common:record.viewVoucher'), (r) => <VoucherLink id={r.voucherId} />),
          col('actions', t('common:record.actions'), (r) => (
            <Can permission="accounting.delete">
              <Button size="sm" variant="secondary" onClick={() => setUndoing(r)}>
                {t('shares:trades.undo')}
              </Button>
            </Can>
          )),
        ]}
      />
      <Drawer open={adding} onOpenChange={setAdding} size="lg" title={t('shares:trades.new')}>
        {adding ? <TradeForm onDone={() => setAdding(false)} /> : null}
      </Drawer>
      <ReasonDialog
        open={undoing !== null}
        onOpenChange={(o) => (o ? undefined : setUndoing(null))}
        title={t('shares:trades.undoTitle')}
        description={t('shares:trades.undoBody')}
        reasonLabel={t('common:record.reason')}
        confirmLabel={t('shares:trades.undo')}
        cancelLabel={t('common:actions.cancel')}
        onSubmit={async (reason) => {
          if (!undoing) return;
          await undo.mutateAsync({ id: undoing.id, reason, version: undoing.version });
          toast({ tone: 'success', title: t('shares:trades.undone') });
        }}
      />
    </>
  );
}
