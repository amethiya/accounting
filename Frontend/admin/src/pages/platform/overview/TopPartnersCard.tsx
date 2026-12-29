import type { PlatformAnalyticsOverviewView } from '@books/shared';

import { formatCount } from './format.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { CardSkeleton, EmptyState, SectionCard, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '../../../shared/ui/index.js';

/** The largest partners by company count. Platform scope only; the page does not render it for a partner admin. */
export function TopPartnersCard({ partners }: { partners: NonNullable<PlatformAnalyticsOverviewView['topPartners']> | undefined }) {
  const { t, i18n } = useAppTranslation('dashboard');
  const n = (value: number) => formatCount(value, i18n.language);
  return (
    <SectionCard title={t('overview.top.title')} description={t('overview.top.description')} bodyClassName="p-0">
      {partners === undefined ? (
        <div className="p-4">
          <CardSkeleton className="h-24" />
        </div>
      ) : partners.length === 0 ? (
        <EmptyState variant="inline" title={t('overview.top.empty')} />
      ) : (
        <Table bare maxHeight="none">
          <caption className="sr-only">{t('overview.top.title')}</caption>
          <TableHeader>
            <tr>
              <TableColumn>{t('overview.top.name')}</TableColumn>
              <TableColumn align="right">{t('overview.top.companies')}</TableColumn>
              <TableColumn align="right">{t('overview.top.caFirms')}</TableColumn>
              <TableColumn align="right">{t('overview.top.users')}</TableColumn>
            </tr>
          </TableHeader>
          <TableBody>
            {partners.map((p) => (
              <TableRow key={p.id}>
                <TableCell rowHeader className="font-medium">{p.name}</TableCell>
                <TableCell kind="money">{n(p.companies)}</TableCell>
                <TableCell kind="money">{n(p.caFirms)}</TableCell>
                <TableCell kind="money">{n(p.users)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </SectionCard>
  );
}
