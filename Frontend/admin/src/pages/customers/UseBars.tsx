import type { UsageArea } from '@books/shared';

import { useAreaName } from '../../entities/customer/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';

export interface UseRow {
  area: UsageArea;
  people: number;
  changes: number;
  /** People in the period before; leave out where there is nothing to compare with. */
  previousPeople?: number;
}

/** One bar per part of the app, as long as the number of people who used it. */
export function UseBars({ rows, limit }: { rows: UseRow[]; limit?: number }) {
  const { t } = useAppTranslation('customers');
  const nameOf = useAreaName();
  const most = Math.max(1, ...rows.map((r) => r.people));
  const sorted = [...rows].sort((a, b) => b.people - a.people || b.changes - a.changes);
  return (
    <ul className="flex flex-col gap-3">
      {sorted.slice(0, limit).map((row) => {
        const before = row.previousPeople;
        const change = before === undefined || before === row.people ? null : row.people - before;
        return (
          <li key={row.area} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 md:grid-cols-[14rem_minmax(0,1fr)_15rem]">
            <span className="text-sm font-medium text-text">{nameOf(row.area)}</span>
            <span className="order-last col-span-2 h-2.5 overflow-hidden rounded-full bg-surface-muted md:order-none md:col-span-1" aria-hidden="true">
              <span className="block h-full rounded-full bg-primary" style={{ width: `${(row.people / most) * 100}%` }} />
            </span>
            <span className="text-right text-sm tabular-nums text-text-muted">
              <span className="font-semibold text-text">{t('usage.people', { count: row.people })}</span>
              {change === null ? null : <span className={change > 0 ? 'text-success' : 'text-danger'}> {t(change > 0 ? 'usage.moreThanBefore' : 'usage.fewerThanBefore', { count: Math.abs(change) })}</span>}
              {', '}
              {t('usage.saves', { count: row.changes })}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
