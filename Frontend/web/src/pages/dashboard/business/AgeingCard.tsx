import type { BillBucket, BusinessSummaryView } from '@books/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import type { DrillDownLinks } from './drillDown.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney, isPositiveMoney } from '../../../shared/lib/money.js';
import { Button, Card, CardSkeleton, SegmentedControl } from '../../../shared/ui/index.js';

type Side = 'receivables' | 'payables';
type Outstanding = NonNullable<BusinessSummaryView['receivables']>;

const BUCKET_BAR: Record<BillBucket, string> = {
  not_due: 'bg-success',
  d0_30: 'bg-warning',
  d31_60: 'bg-warning',
  d61_90: 'bg-danger',
  d90_plus: 'bg-danger',
};

function bucketAmounts(figure: Outstanding): { key: BillBucket; amount: string }[] {
  return [
    { key: 'not_due', amount: figure.notDue },
    { key: 'd0_30', amount: figure.buckets.d0_30 },
    { key: 'd31_60', amount: figure.buckets.d31_60 },
    { key: 'd61_90', amount: figure.buckets.d61_90 },
    { key: 'd90_plus', amount: figure.buckets.d90_plus },
  ];
}

interface AgeingCardProps {
  summary: BusinessSummaryView | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  links: DrillDownLinks;
}

/**
 * Receivables and payables by age (T-2711 D5). Only the sides the server returned are offered. The bar widths and the share
 * text use `Number()` for display geometry only; every amount is formatted from its decimal string.
 */
export function AgeingCard({ summary, isLoading, isError, onRetry, links }: AgeingCardProps) {
  const { t } = useAppTranslation('dashboard');
  const [chosen, setChosen] = useState<Side>('receivables');

  const sides: Side[] = [];
  if (summary?.receivables) sides.push('receivables');
  if (summary?.payables) sides.push('payables');

  if (isLoading) {
    return (
      <Card className="flex flex-col gap-3 p-4">
        <h3 className="text-base font-semibold text-text">{t('business.ageing.title')}</h3>
        <CardSkeleton className="h-40" />
      </Card>
    );
  }
  if (isError) {
    return (
      <Card className="flex flex-col items-start gap-3 p-5">
        <h3 className="text-base font-semibold text-text">{t('business.ageing.title')}</h3>
        <p className="text-sm text-text-muted">{t('business.loadFailed', { label: t('business.ageing.title') })}</p>
        <Button type="button" size="sm" variant="secondary" onClick={onRetry}>
          {t('business.retry')}
        </Button>
      </Card>
    );
  }
  if (!summary || sides.length === 0) return null;

  const side: Side = sides.includes(chosen) ? chosen : (sides[0] ?? 'receivables');
  const figure = summary[side];
  if (!figure) return null;
  const rows = bucketAmounts(figure);
  const total = Number(figure.openTotal);

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-text">{t('business.ageing.title')}</h3>
          <p className="text-sm text-text-muted">
            {t('business.ageing.description', {
              date: formatDate(figure.asOf),
            })}
          </p>
        </div>
        {sides.length > 1 ? (
          <SegmentedControl
            aria-label={t('business.ageing.tabs.label')}
            value={side}
            onValueChange={(v) => setChosen(v === 'payables' ? 'payables' : 'receivables')}
            options={sides.map((s) => ({
              value: s,
              label: t(`business.ageing.tabs.${s}`),
            }))}
          />
        ) : null}
      </div>

      {isPositiveMoney(figure.openTotal) ? (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => {
            const share = total > 0 ? Math.max(0, Math.min(100, (Number(row.amount) / total) * 100)) : 0;
            const label = t(`business.ageing.buckets.${row.key}`);
            const href = links.outstanding(side, row.key);
            const body = (
              <>
                <span className="flex items-center justify-between gap-3 text-sm">
                  <span className="font-medium text-text">{label}</span>
                  <span className="tabular-nums text-text">{formatMoney(row.amount)}</span>
                </span>
                <span aria-hidden="true" className="block h-2 overflow-hidden rounded-full bg-surface-muted">
                  <span className={`block h-full rounded-full ${BUCKET_BAR[row.key]}`} style={{ width: `${share}%` }} />
                </span>
                <span className="text-xs text-text-muted">{t('business.ageing.share', { percent: share.toFixed(0) })}</span>
              </>
            );
            return (
              <li key={row.key}>
                {href ? (
                  <Link
                    to={href}
                    aria-label={t('business.ageing.open', { label })}
                    className="flex flex-col gap-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {body}
                  </Link>
                ) : (
                  <div className="flex flex-col gap-1">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="py-6 text-center text-sm text-text-muted">{t('business.ageing.empty')}</p>
      )}

      <p className="border-t border-border pt-3 text-sm font-medium text-text">
        {t('business.ageing.total', {
          amount: formatMoney(figure.openTotal),
          count: figure.partyCount,
        })}
      </p>
    </Card>
  );
}
