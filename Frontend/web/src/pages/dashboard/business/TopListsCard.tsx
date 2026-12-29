import type { BusinessTopView, DashboardPeriodKey } from '@books/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { useTopListLinks } from './drillDown.js';
import type { DateWindow, TopListKind } from './drillDown.js';
import { useBusinessTop } from '../../../entities/dashboard/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatMoney, formatQuantity, isPositiveMoney } from '../../../shared/lib/money.js';
import { Button, Card, CardSkeleton, SegmentedControl } from '../../../shared/ui/index.js';

interface ListRow {
  id: string;
  name: string;
  amount: string;
  detail?: string | undefined;
  href: string | null;
}

interface TopListsCardProps {
  period: DashboardPeriodKey;
}

const LINK_CLASS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md';

function pickKinds(data: BusinessTopView): Exclude<TopListKind, 'expenses'>[] {
  const kinds: Exclude<TopListKind, 'expenses'>[] = [];
  if (data.customers) kinds.push('customers');
  if (data.items) kinds.push('items');
  if (data.suppliers) kinds.push('suppliers');
  return kinds;
}

/**
 * Top customers, items and suppliers for the dashboard period (T-2712 D1). Only the lists the server returned get a tab.
 * `Number()` sizes the proportional bars and the share text only; every amount is printed from its decimal string.
 */
export function TopListsCard({ period }: TopListsCardProps) {
  const { t } = useAppTranslation('dashboard');
  const links = useTopListLinks();
  const query = useBusinessTop(period);
  const [chosen, setChosen] = useState<Exclude<TopListKind, 'expenses'>>('customers');

  if (query.isLoading) {
    return (
      <Card className="flex flex-col gap-3 p-4" aria-busy="true">
        <h3 className="text-base font-semibold text-text">{t('business.top.title')}</h3>
        <CardSkeleton className="h-48" />
      </Card>
    );
  }
  if (query.isError) {
    return (
      <Card className="flex flex-col items-start gap-3 p-5">
        <h3 className="text-base font-semibold text-text">{t('business.top.title')}</h3>
        <p className="text-sm text-text-muted">{t('business.loadFailed', { label: t('business.top.title') })}</p>
        <Button type="button" size="sm" variant="secondary" onClick={() => void query.refetch()}>
          {t('business.retry')}
        </Button>
      </Card>
    );
  }
  const data = query.data;
  if (!data) return null;
  const kinds = pickKinds(data);
  if (kinds.length === 0) return null;

  const kind = kinds.includes(chosen) ? chosen : (kinds[0] ?? 'customers');
  const window: DateWindow = {
    dateFrom: data.period.from,
    dateTo: data.period.to,
  };

  let rows: ListRow[] = [];
  let others: string | null = null;
  if (kind === 'customers' && data.customers) {
    rows = data.customers.rows.map((r) => ({
      id: r.id,
      name: r.name,
      amount: r.netTotal,
      detail: t('business.top.invoices', { count: r.invoiceCount }),
      href: links.party('customers', r.id, window),
    }));
    others = data.customers.othersNetTotal;
  } else if (kind === 'suppliers' && data.suppliers) {
    rows = data.suppliers.rows.map((r) => ({
      id: r.id,
      name: r.name,
      amount: r.netTotal,
      detail: t('business.top.bills', { count: r.billCount }),
      href: links.party('suppliers', r.id, window),
    }));
    others = data.suppliers.othersNetTotal;
  } else if (kind === 'items' && data.items) {
    rows = data.items.rows.map((r) => ({
      id: r.id,
      name: r.name,
      amount: r.netTaxable,
      detail: `${formatQuantity(r.netQty)}${r.unit ? ` ${r.unit}` : ''}`,
      href: links.report('items', window),
    }));
  }

  const hasOthers = others !== null && isPositiveMoney(others);
  const totalNumber = rows.reduce((sum, r) => sum + Number(r.amount), 0) + (hasOthers ? Number(others) : 0);
  const share = (amount: string) => (totalNumber > 0 ? Math.max(0, Math.min(100, (Number(amount) / totalNumber) * 100)) : 0);
  const viewAll = links.report(kind, window);

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-text">{t('business.top.title')}</h3>
          <p className="text-sm text-text-muted">{t('business.top.description')}</p>
        </div>
        {kinds.length > 1 ? (
          <SegmentedControl
            aria-label={t('business.top.tabs.label')}
            value={kind}
            onValueChange={(v) => setChosen(v === 'items' ? 'items' : v === 'suppliers' ? 'suppliers' : 'customers')}
            options={kinds.map((k) => ({
              value: k,
              label: t(`business.top.tabs.${k}`),
            }))}
          />
        ) : null}
      </div>

      {rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-text-muted">{t(`business.top.empty.${kind}`)}</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {rows.map((row, index) => {
            const body = (
              <>
                <span className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-baseline gap-2">
                    <span className="w-5 shrink-0 text-xs tabular-nums text-text-muted">{index + 1}</span>
                    <span className="truncate font-medium text-text" title={row.name}>
                      {row.name}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums text-text">{formatMoney(row.amount)}</span>
                </span>
                <span className="flex items-center gap-2 pl-7">
                  <span aria-hidden="true" className="block h-1.5 flex-1 overflow-hidden rounded-full bg-surface-muted">
                    <span className="block h-full rounded-full bg-chart-1" style={{ width: `${share(row.amount)}%` }} />
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-text-muted">{share(row.amount).toFixed(0)}%</span>
                </span>
                {row.detail ? <span className="pl-7 text-xs text-text-muted">{row.detail}</span> : null}
              </>
            );
            return (
              <li key={row.id}>
                {row.href ? (
                  <Link to={row.href} className={`flex flex-col gap-1 ${LINK_CLASS}`}>
                    {body}
                  </Link>
                ) : (
                  <div className="flex flex-col gap-1">{body}</div>
                )}
              </li>
            );
          })}
          {hasOthers && others !== null ? (
            <li className="flex items-baseline justify-between gap-3 border-t border-border pt-3 text-sm text-text-subtle">
              <span className="pl-7">{t('business.top.others')}</span>
              <span className="tabular-nums">{formatMoney(others)}</span>
            </li>
          ) : null}
        </ol>
      )}

      {viewAll ? (
        <Link to={viewAll} className={`self-start text-sm font-medium text-primary underline-offset-2 hover:underline ${LINK_CLASS}`}>
          {t('business.top.viewReport', {
            name: t(`business.top.tabs.${kind}`),
          })}
        </Link>
      ) : null}
    </Card>
  );
}
