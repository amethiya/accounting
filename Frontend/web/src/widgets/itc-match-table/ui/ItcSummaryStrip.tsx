import type { ItcMatchSummaryView } from '@books/shared';
import { AlertTriangle } from 'lucide-react';
import { Link } from 'react-router-dom';

import { GstHeadAmounts } from '../../../entities/gst/index.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { formatCount } from '../../../shared/lib/format-count.js';
import { Skeleton, cn } from '../../../shared/ui/index.js';
import { ITC_TILE_STATUSES } from '../model/tiles.js';
import type { ItcTileKey } from '../model/tiles.js';

const TILE_ORDER: ItcTileKey[] = ['matched', 'review', 'missing', 'notInBooks', 'ignored'];
const TILE_TONE: Record<ItcTileKey, string> = {
  matched: 'text-success',
  review: 'text-warning',
  missing: 'text-danger',
  notInBooks: 'text-warning',
  ignored: 'text-text-muted',
};

export interface ItcSummaryStripProps {
  summary: ItcMatchSummaryView | undefined;
  loading: boolean;
  active: ReadonlySet<ItcTileKey>;
  onToggle: (key: ItcTileKey) => void;
}

function countOf(summary: ItcMatchSummaryView, key: ItcTileKey): number {
  return ITC_TILE_STATUSES[key].reduce((n, status) => n + (summary.counts[status] ?? 0), 0);
}

/** Five count tiles that filter the table, and the credit at stake in rupees (T-1913 D4). Money stays decimal strings. */
export function ItcSummaryStrip({ summary, loading, active, onToggle }: ItcSummaryStripProps) {
  const { t } = useGstTranslation();
  if (loading || !summary) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label={t('gst:itc.tiles.label')} className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {TILE_ORDER.map((key) => {
          const selected = active.has(key);
          return (
            <button
              key={key}
              type="button"
              aria-pressed={selected}
              onClick={() => onToggle(key)}
              className={cn(
                'flex min-w-0 flex-col gap-1 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected ? 'border-primary bg-primary-subtle' : 'border-border bg-surface hover:bg-surface-muted',
              )}
            >
              <span className="text-xs font-medium text-text-muted">{t(`gst:itc.tiles.${key}`)}</span>
              <span className={cn('text-2xl font-semibold tabular-nums', TILE_TONE[key])}>{formatCount(countOf(summary, key))}</span>
            </button>
          );
        })}
      </div>

      {summary.fallback ? (
        <div role="status" className="flex items-start gap-2 rounded-md border border-warning bg-warning-subtle p-3 text-sm text-warning">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {t('gst:itc.money.fallback')}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 rounded-lg border border-border bg-surface p-4 lg:grid-cols-3">
        <MoneyBlock title={t('gst:itc.money.claimable')} heads={summary.totals.claimable} emphasis />
        <MoneyBlock title={t('gst:itc.money.deferred')} heads={summary.totals.deferred} />
        <MoneyBlock title={t('gst:itc.money.portalOnly')} heads={summary.totals.portalOnly} />
        <p className="text-xs text-text-muted lg:col-span-3">
          {summary.basis === 'matched_2b' ? t('gst:itc.money.basis2b') : t('gst:itc.money.basisBooks')}{' '}
          <Link to="/gst/settings" className="text-primary underline underline-offset-2">
            {t('gst:itc.money.changeBasis')}
          </Link>
        </p>
      </div>
    </div>
  );
}

function MoneyBlock({ title, heads, emphasis = false }: { title: string; heads: { igst: string; cgst: string; sgst: string; cess: string }; emphasis?: boolean }) {
  return (
    <section className={cn('flex min-w-0 flex-col gap-2', emphasis && 'lg:border-r lg:border-border lg:pr-4')}>
      <h3 className={cn('text-sm font-semibold', emphasis ? 'text-success' : 'text-text')}>{title}</h3>
      <GstHeadAmounts igst={heads.igst} cgst={heads.cgst} sgst={heads.sgst} cess={heads.cess} />
    </section>
  );
}
