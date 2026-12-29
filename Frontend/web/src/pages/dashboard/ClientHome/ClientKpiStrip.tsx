import { useBusinessSummary } from '../../../entities/dashboard/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Button } from '../../../shared/ui/index.js';
import { KpiTile } from '../business/KpiTile.js';
import { useKpiTiles } from '../business/useKpiTiles.js';

const ORDER = ['sales', 'receivables', 'cashBank', 'purchases'] as const;

/**
 * Four figures for the owner of a firm-managed company (T-2712 D5): Sales, Receivables, Cash and bank, Purchases,
 * financial year to date. A tile the server withheld (no permission) is absent; the strip is absent when all are. No period
 * selector here: the full dashboard is for the accountant's side.
 */
export function ClientKpiStrip() {
  const { t } = useAppTranslation('dashboard');
  const query = useBusinessSummary('thisFy');
  const tiles = useKpiTiles(query.data);

  if (query.isError) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-lg border border-border bg-surface p-5 shadow-card">
        <p className="text-sm text-text-muted">{t('business.loadFailed', { label: t('client.kpi.title') })}</p>
        <Button type="button" size="sm" variant="secondary" onClick={() => void query.refetch()}>
          {t('business.retry')}
        </Button>
      </div>
    );
  }
  const shown = ORDER.flatMap((key) => (tiles[key] ? [{ key, tile: tiles[key] }] : []));
  if (shown.length === 0) return null;

  return (
    <section aria-label={t('client.kpi.title')} aria-busy={query.isLoading} className="flex flex-col gap-3">
      <p className="text-sm text-text-muted">{t('client.kpi.fyToDate')}</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {shown.map(({ key, tile }) => (
          <KpiTile key={key} {...tile} changePct={undefined} />
        ))}
      </div>
    </section>
  );
}
