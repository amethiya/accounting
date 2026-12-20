import type { Gstr3bView } from '@books/shared';
import { Link } from 'react-router-dom';

import { GstHeadAmounts, convertPeriod, periodKind, periodRoute } from '../../../entities/gst/index.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { todayIso } from '../../../shared/lib/dates.js';
import { SectionCard } from '../../../shared/ui/index.js';

/** Credit left out of this return and why (T-1914 D2): not in the supplier's GSTR-2B yet, or past the claim deadline. */
export function NotClaimedPanel({ notClaimed, period }: { notClaimed: Gstr3bView['notClaimed']; period: string }) {
  const { t } = useGstTranslation();
  if (notClaimed.length === 0) return null;
  const month = periodKind(period) === 'month' ? period : convertPeriod(period, 'month', todayIso());
  return (
    <SectionCard title={t('gst:gstr3b.notClaimed.title')} description={t('gst:gstr3b.notClaimed.description')}>
      <ul className="flex flex-col gap-4">
        {notClaimed.map((row) => (
          <li key={row.reason} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-medium text-text">{t(`gst:gstr3b.notClaimed.reason.${row.reason}`)}</span>
              <span className="tabular-nums text-text-muted">{t('gst:gstr3b.notClaimed.documents', { count: row.documentCount })}</span>
            </div>
            <GstHeadAmounts {...row.heads} />
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm">
        <Link
          to={periodRoute('/gst/gstr2b', month, { tile: 'missing' })}
          className="font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('gst:gstr3b.notClaimed.link')}
        </Link>
      </p>
    </SectionCard>
  );
}
