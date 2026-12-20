import type { Gstr1SummaryView } from '@books/shared';
import { Link } from 'react-router-dom';

import { periodRoute } from '../../../entities/gst/index.js';
import { enumLabel, useGstTranslation } from '../../../shared/i18n/index.js';
import { formatMoney, sumMoney } from '../../../shared/lib/money.js';
import { SectionCard, cn } from '../../../shared/ui/index.js';
import { GST_SECTION_LINKS_LIVE } from '../model/sectionLinks.js';

const TILE = 'flex min-w-0 flex-col gap-1 rounded-md border border-border bg-surface p-3 text-left';
const LINK =
  'transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** The nine GSTR-1 section totals as compact tiles (T-1911 D3 part 3). Tiles link to `/gst/gstr1?section=` once that page exists (T-1912). */
export function GstSectionStrip({ summary, period }: { summary: Gstr1SummaryView; period: string }) {
  const { t } = useGstTranslation();
  return (
    <SectionCard title={t('gst:sections.title')} description={t('gst:sections.description')}>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {summary.sections.map((s) => {
          const tax = sumMoney([s.igst, s.cgst, s.sgst, s.cess]);
          const body = (
            <>
              <span className="text-sm font-semibold text-text">{enumLabel(t, 'gstr1Section', s.section)}</span>
              <span className="text-xs text-text-muted">{t('gst:sections.documents', { count: s.documentCount })}</span>
              <span className="text-sm tabular-nums text-text">{t('gst:sections.taxable', { amount: formatMoney(s.taxable) })}</span>
              <span className="text-xs tabular-nums text-text-muted">{t('gst:sections.tax', { amount: formatMoney(tax) })}</span>
            </>
          );
          return (
            <li key={s.section}>
              {GST_SECTION_LINKS_LIVE ? (
                <Link to={periodRoute('/gst/gstr1', period, { section: s.section })} className={cn(TILE, LINK)}>
                  {body}
                </Link>
              ) : (
                <div className={TILE}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}
