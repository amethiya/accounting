import type { PlatformAnalyticsOverviewView } from '@books/shared';

import { formatCount } from './format.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { EmptyState, SectionCard, Skeleton } from '../../../shared/ui/index.js';

/** The largest partners by company count. Platform scope only; the page does not render it for a partner admin. */
export function TopPartnersCard({ partners }: { partners: NonNullable<PlatformAnalyticsOverviewView['topPartners']> | undefined }) {
  const { t, i18n } = useAppTranslation('dashboard');
  const n = (value: number) => formatCount(value, i18n.language);
  return (
    <SectionCard title={t('overview.top.title')} description={t('overview.top.description')} bodyClassName="p-0">
      {partners === undefined ? (
        <div className="p-4">
          <Skeleton className="h-24 w-full" />
        </div>
      ) : partners.length === 0 ? (
        <EmptyState variant="inline" title={t('overview.top.empty')} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">{t('overview.top.title')}</caption>
            <thead>
              <tr className="border-b border-border text-left text-text-muted">
                <th scope="col" className="px-4 py-2 font-medium">{t('overview.top.name')}</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">{t('overview.top.companies')}</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">{t('overview.top.caFirms')}</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">{t('overview.top.users')}</th>
              </tr>
            </thead>
            <tbody>
              {partners.map((p) => (
                <tr key={p.id} className="border-b border-border last:border-0">
                  <th scope="row" className="px-4 py-2 text-left font-medium text-text">{p.name}</th>
                  <td className="px-4 py-2 text-right tabular-nums">{n(p.companies)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{n(p.caFirms)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{n(p.users)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );
}
