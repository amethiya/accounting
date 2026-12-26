import { scripPriceBody } from '@books/shared';
import type { ScripPriceBody, ScripView, ShareHoldingView, ShareLotView } from '@books/shared';
import { Coins, TrendingUp, Wallet } from 'lucide-react';
import { useState } from 'react';

import { getShareHoldings, setScripPrice } from '../../shared/api/shares.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useSharesTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity, formatRate } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, Button, Can, Drawer, Form, PlainTable, StatCard, col, toast } from '../../shared/ui/index.js';

const orDash = (amount: string | null | undefined) => (amount == null ? '—' : formatMoney(amount));

function PriceForm({ scrip, onDone }: { scrip: ScripView; onDone: () => void }) {
  const { t } = useSharesTranslation();
  const save = useModuleMutation((body: ScripPriceBody) => setScripPrice(scrip.id, body));
  return (
    <Form
      columns={1}
      schema={scripPriceBody}
      initialValues={{ price: scrip.price ?? '', date: todayIso(), version: scrip.version }}
      onCancel={onDone}
      onSubmit={async (body: ScripPriceBody) => {
        await save.mutateAsync(body);
        toast({ tone: 'success', title: t('common:record.saved') });
        onDone();
      }}
      fields={[
        { name: 'price', label: t('shares:field.price'), type: 'rate', required: true },
        { name: 'date', label: t('shares:field.priceDate'), type: 'date', required: true },
      ]}
    />
  );
}

/** `/shares/holdings`: what is held now, what it cost, and what it is worth at the last price typed in. */
export function ShareHoldingsPage() {
  const { t } = useSharesTranslation();
  const query = useModuleQuery(['shares', 'holdings'], getShareHoldings);
  const [pricing, setPricing] = useState<ScripView | null>(null);
  const [viewing, setViewing] = useState<ShareHoldingView | null>(null);
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('shares:tab.holdings')} />;
  const totals = query.data?.totals;
  const gain = totals?.gain ?? null;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard tone="primary" icon={Wallet} label={t('shares:field.cost')} value={orDash(totals?.cost)} loading={query.isLoading} />
        <StatCard tone="info" icon={Coins} label={t('shares:field.value')} value={orDash(totals?.value)} loading={query.isLoading} />
        <StatCard tone={gain?.startsWith('-') ? 'danger' : 'success'} icon={TrendingUp} label={t('shares:field.gain')} value={orDash(gain)} loading={query.isLoading} />
      </div>
      {totals && totals.withoutPrice > 0 ? <Alert tone="warning" title={t('shares:holdings.withoutPrice', { count: totals.withoutPrice })} /> : null}
      <p className="text-sm text-text-muted">{t('shares:holdings.valueNote')}</p>
      <PlainTable<ShareHoldingView>
        tableId="shares.holdings"
        rows={query.data?.data ?? []}
        loading={query.isLoading}
        getRowId={(r) => `${r.scrip.id}-${r.portfolio}`}
        emptyTitle={t('shares:holdings.emptyTitle')}
        emptyBody={t('shares:holdings.emptyBody')}
        onRowClick={setViewing}
        columns={[
          col('scrip', t('shares:field.scrip'), (r) => <span className="font-medium">{r.scrip.name}</span>, { mobile: 'title' }),
          col('portfolio', t('shares:field.portfolio'), (r) => t(`shares:portfolio.${r.portfolio}`), { mobile: 'subtitle' }),
          col('quantity', t('shares:field.quantity'), (r) => formatQuantity(r.quantity), { kind: 'number' }),
          col('average', t('shares:field.average'), (r) => formatRate(r.averageCost), { kind: 'money' }),
          col('cost', t('shares:field.cost'), (r) => formatMoney(r.cost), { kind: 'money' }),
          col('price', t('shares:field.price'), (r) =>
            r.scrip.price ? (
              <span>
                {formatRate(r.scrip.price)} {r.scrip.priceDate ? <span className="text-xs text-text-muted">{t('shares:holdings.asOf', { date: formatDate(r.scrip.priceDate) })}</span> : null}
              </span>
            ) : (
              t('shares:holdings.noPrice')
            ), { kind: 'money' }),
          col('value', t('shares:field.value'), (r) => orDash(r.value), { kind: 'money' }),
          col('gain', t('shares:field.gain'), (r) => orDash(r.gain), { kind: 'money' }),
          col('actions', t('common:record.actions'), (r) => (
            <span className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); setViewing(r); }}>
                {t('shares:holdings.lots')}
              </Button>
              <Can permission="accounting.edit">
                <Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); setPricing(r.scrip); }}>
                  {t('shares:holdings.updatePrice')}
                </Button>
              </Can>
            </span>
          )),
        ]}
      />
      <Drawer open={pricing !== null} onOpenChange={(o) => (o ? undefined : setPricing(null))} title={pricing?.name ?? ''}>
        {pricing ? <PriceForm key={pricing.id} scrip={pricing} onDone={() => setPricing(null)} /> : null}
      </Drawer>
      <Drawer open={viewing !== null} onOpenChange={(o) => (o ? undefined : setViewing(null))} title={viewing ? t('shares:holdings.lotsTitle', { name: viewing.scrip.name }) : ''}>
        {viewing ? (
          <PlainTable<ShareLotView & { id: string }>
            tableId="shares.lots"
            rows={viewing.lots.map((l, i) => ({ ...l, id: String(i) }))}
            emptyTitle={t('shares:holdings.emptyTitle')}
            columns={[
              col('date', t('shares:holdings.boughtOn'), (l) => formatDate(l.date), { kind: 'date', mobile: 'title' }),
              col('quantity', t('shares:field.quantity'), (l) => formatQuantity(l.quantity), { kind: 'number' }),
              col('cost', t('shares:field.cost'), (l) => formatMoney(l.cost), { kind: 'money' }),
              ...(viewing.portfolio === 'investment' ? [col<ShareLotView & { id: string }>('long', t('shares:holdings.longFrom'), (l) => formatDate(l.longTermFrom), { kind: 'date' })] : []),
            ]}
          />
        ) : null}
      </Drawer>
    </div>
  );
}
