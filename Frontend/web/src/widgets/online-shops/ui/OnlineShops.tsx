import type { OnlineShopView } from '@books/shared';
import { Store } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useOnlineShops } from '../../../entities/online-shop/index.js';
import { EditOnlineShop } from '../../../features/edit-online-shop/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { htmlLang, useBookImportTranslation } from '../../../shared/i18n/index.js';
import { formatDate, formatMonth } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { REPORT_NUM, REPORT_TABLE, REPORT_TH, REPORT_THEAD, REPORT_WRAP } from '../../../shared/lib/reportTable.js';
import { ApiErrorState, EmptyState, SectionCard, Skeleton } from '../../../shared/ui/index.js';

function Shop({ shop }: { shop: OnlineShopView }) {
  const { t, i18n } = useBookImportTranslation();
  const canSeeAccount = usePermission('masters.view');
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="break-words text-base font-semibold text-text">{shop.name}</h4>
          <p className={shop.gstin ? 'text-sm tabular-nums text-text-muted' : 'text-sm text-warning'}>{shop.gstin ?? t('bookImport:shops.noGstin')}</p>
          {shop.lastDate ? <p className="text-xs text-text-muted">{t('bookImport:shops.lastSale', { date: formatDate(shop.lastDate) })}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {canSeeAccount ? (
            <Link to={`/masters/customers/${shop.partyId}`} className="text-sm text-primary underline underline-offset-2">
              {t('bookImport:shops.account')}
            </Link>
          ) : null}
          <EditOnlineShop shop={shop} />
        </div>
      </div>
      {shop.months.length > 0 ? (
        <div className={REPORT_WRAP}>
          <table className={REPORT_TABLE}>
            <caption className="sr-only">{shop.name}</caption>
            <thead className={REPORT_THEAD}>
              <tr>
                <th scope="col" className={`${REPORT_TH} text-left`}>{t('bookImport:shops.month')}</th>
                <th scope="col" className={`${REPORT_TH} text-right`}>{t('bookImport:shops.sales')}</th>
                <th scope="col" className={`${REPORT_TH} text-right`}>{t('bookImport:shops.returns')}</th>
                <th scope="col" className={`${REPORT_TH} text-right`}>{t('bookImport:shops.tax')}</th>
              </tr>
            </thead>
            <tbody>
              {shop.months.map((m) => (
                <tr key={m.month} className="border-t border-border">
                  <td className="px-3 py-2 text-text">{formatMonth(m.month, htmlLang(i18n.language))}</td>
                  <td className={REPORT_NUM}>{formatMoney(m.sales)}</td>
                  <td className={REPORT_NUM}>{formatMoney(m.returned)}</td>
                  <td className={REPORT_NUM}>{formatMoney(m.tax)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </li>
  );
}

/** Every online shop of the company, with its latest months (`sales.view`). */
export function OnlineShops() {
  const { t } = useBookImportTranslation();
  const allowed = usePermission('sales.view');
  const query = useOnlineShops();
  if (!allowed) return null;
  return (
    <SectionCard title={t('bookImport:shops.title')} description={t('bookImport:shops.description')}>
      {query.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('bookImport:shops.what')} />
      ) : query.data.items.length === 0 ? (
        <EmptyState icon={Store} variant="inline" title={t('bookImport:shops.empty')} description={t('bookImport:shops.emptyHint')} />
      ) : (
        <ul className="flex flex-col gap-4">
          {query.data.items.map((shop) => (
            <Shop key={shop.id} shop={shop} />
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
