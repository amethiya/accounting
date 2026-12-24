import type { ReportCatalogItem } from '@books/shared';
import { FileSpreadsheet } from 'lucide-react';
import { Link } from 'react-router-dom';

import { reportEntryFor } from '../../../entities/report/index.js';
import { ToggleReportFavourite } from '../../../features/toggle-report-favourite/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';

export interface ReportCardProps {
  item: ReportCatalogItem;
}

/**
 * One report as a card (T-1721 D3): title, one-line description, the favourite star and an Excel/PDF hint when
 * the user may export it. The whole card is one link (the star sits above it); `f` on a focused card toggles
 * the favourite (handled by the grid). Renders nothing for a key the web has no page for.
 */
export function ReportCard({ item }: ReportCardProps) {
  const { t } = useAppTranslation('reports');
  const entry = reportEntryFor(item.key);
  if (!entry) return null;
  return (
    <li className="group relative flex flex-col gap-2 rounded-lg border border-border bg-surface p-4 shadow-card transition-colors focus-within:ring-2 focus-within:ring-ring hover:border-primary">
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 text-base font-semibold text-text">
          <Link
            to={entry.path}
            data-report-card-link={item.key}
            className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none group-hover:text-primary"
          >
            {t(`items.${item.key}.title`)}
          </Link>
        </h3>
        <span className="relative z-[1] -mr-1 -mt-1">
          <ToggleReportFavourite reportKey={item.key} />
        </span>
      </div>
      <p className="text-sm text-text-muted">{t(`items.${item.key}.description`)}</p>
      {item.canExport ? (
        <p className="mt-auto inline-flex items-center gap-1 pt-1 text-xs text-text-subtle">
          <FileSpreadsheet aria-hidden="true" className="h-3.5 w-3.5" />
          {t('centre.exportHint')}
        </p>
      ) : null}
    </li>
  );
}
