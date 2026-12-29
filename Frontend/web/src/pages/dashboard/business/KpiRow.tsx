import type { BusinessSummaryView, DashboardPeriodKey } from '@books/shared';
import { Link } from 'react-router-dom';

import type { DrillTarget } from './drillDown.js';
import { KpiTile } from './KpiTile.js';
import { useKpiTiles } from './useKpiTiles.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Button } from '../../../shared/ui/index.js';

interface KpiRowProps {
  summary: BusinessSummaryView | undefined;
  period: DashboardPeriodKey;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}

const ORDER: DrillTarget[] = ['sales', 'receivables', 'cashBank', 'purchases', 'expenses', 'payables'];
const GRID = 'grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3';

/** The six KPI tiles. A tile whose data is `null` (the server withheld it) is simply not rendered. */
export function KpiRow({ summary, period, isLoading, isError, onRetry }: KpiRowProps) {
  const { t } = useAppTranslation('dashboard');
  const canCreateInvoice = usePermission('sales.create');
  const tiles = useKpiTiles(summary);

  if (isError || (!summary && !isLoading)) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-lg border border-border bg-surface p-5 shadow-card">
        <p className="text-sm text-text-muted">{t('business.loadFailed', { label: t('business.title') })}</p>
        <Button type="button" size="sm" variant="secondary" onClick={onRetry}>
          {t('business.retry')}
        </Button>
      </div>
    );
  }

  const compare = t(`business.compare.${period}`);

  return (
    <div className={GRID} aria-busy={isLoading}>
      {ORDER.map((key) => {
        const tile = tiles[key];
        if (!tile) return null;
        // An empty tile carries a create link instead of a drill-down: a link inside a link is invalid markup.
        const create = key === 'sales' && tile.hint !== undefined && canCreateInvoice;
        return (
          <KpiTile
            key={key}
            {...tile}
            compareLabel={compare}
            {...(create
              ? {
                  href: null,
                  footer: (
                    <Link
                      to="/sales/invoices/new"
                      className="font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {t('business.kpi.sales.create')}
                    </Link>
                  ),
                }
              : {})}
          />
        );
      })}
    </div>
  );
}
