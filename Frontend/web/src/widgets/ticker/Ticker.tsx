import type { TickerItem, TickerKey } from '@books/shared';
import { Pause, Play } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { useDocumentDefaults } from '../../entities/company-settings/index.js';
import { getTicker } from '../../entities/dashboard/index.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useReducedMotion } from '../../shared/hooks/useReducedMotion.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { readTickerPaused, writeTickerPaused } from '../../shared/lib/nav-prefs.js';
import { Button, cn } from '../../shared/ui/index.js';

const PAGE_OF: Record<TickerKey, string> = {
  cash: '/reports/cash-book',
  bank: '/banking',
  overdueReceivables: '/outstanding/receivables',
  overduePayables: '/outstanding/payables',
  gstDue: '/gst/gstr3b',
  tdsDue: '/tds',
  lowStock: '/inventory/stock',
};

const TONE: Record<TickerItem['state'], string> = { plain: 'text-text', soon: 'text-warning', late: 'text-danger' };

/** One run of the items. The second run only fills the loop, so it is hidden from the keyboard and from screen readers. */
function Run({ items, copy }: { items: TickerItem[]; copy?: boolean }) {
  const { t } = useAppTranslation('dashboard');
  return (
    <ul className="flex shrink-0 items-center" aria-hidden={copy}>
      {items.map((i) => (
        <li key={i.key} className="shrink-0 px-5">
          <Link
            to={PAGE_OF[i.key]}
            tabIndex={copy ? -1 : undefined}
            className="flex items-baseline gap-2 whitespace-nowrap rounded-sm text-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="text-text-muted">{t(`ticker.${i.key}`)}</span>
            {i.amount !== null ? <span className={cn('font-semibold tabular-nums', TONE[i.state])}>{formatMoney(i.amount)}</span> : null}
            {i.amount === null && i.count !== null ? <span className={cn('font-semibold tabular-nums', TONE[i.state])}>{i.count}</span> : null}
            {i.date !== null ? <span className={cn('tabular-nums', TONE[i.state])}>{t(i.state === 'late' ? 'ticker.wasDue' : 'ticker.by', { date: formatDate(i.date) })}</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * T-6709: the moving strip under the top bar, for a company that switched it on. It stops under the mouse, while the
 * keyboard is inside it and with its own button, and never moves for a person who asked their computer for less motion.
 */
export function Ticker() {
  const { t } = useAppTranslation('dashboard');
  const { mode } = useActingContext();
  const reduced = useReducedMotion();
  const [paused, setPaused] = useState(readTickerPaused);
  const inCompany = mode === 'company';
  const on = useDocumentDefaults(inCompany).data?.features.some((f) => f.key === 'ticker' && f.enabled) === true;
  const query = useModuleQuery(['ticker'], getTicker, inCompany && on, { staleTime: 60_000, refetchInterval: 5 * 60_000 });
  const items = query.data?.items ?? [];
  if (!inCompany || !on || items.length === 0) return null;

  const moving = !reduced && !paused;
  const toggle = () => {
    writeTickerPaused(!paused);
    setPaused(!paused);
  };
  return (
    <section aria-label={t('ticker.title')} className="flex h-9 shrink-0 items-center border-b border-border bg-surface" data-testid="ticker">
      <div className={cn('group/ticker flex min-w-0 flex-1', moving ? 'overflow-hidden' : 'overflow-x-auto')}>
        <div className={cn('flex min-w-max', moving && 'animate-ticker group-focus-within/ticker:[animation-play-state:paused] group-hover/ticker:[animation-play-state:paused]')} data-testid="ticker-run">
          <Run items={items} />
          {moving ? <Run items={items} copy /> : null}
        </div>
      </div>
      {reduced ? null : (
        <Button type="button" variant="ghost" size="icon" className="mx-1 h-7 w-7 shrink-0" aria-label={t(paused ? 'ticker.play' : 'ticker.pause')} onClick={toggle}>
          {paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
        </Button>
      )}
    </section>
  );
}
