import type { OnlineShopView } from '@books/shared';
import { Store } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useOnlineShops } from '../../../entities/online-shop/index.js';
import { EditOnlineShop } from '../../../features/edit-online-shop/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { htmlLang, useBookImportTranslation } from '../../../shared/i18n/index.js';
import { formatDate, formatMonth } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { ApiErrorState, CardSkeleton, EmptyState, SectionCard, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '../../../shared/ui/index.js';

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
        <Table aria-label={shop.name}>
            <TableHeader>
              <tr>
                <TableColumn>{t('bookImport:shops.month')}</TableColumn>
                <TableColumn align="right">{t('bookImport:shops.sales')}</TableColumn>
                <TableColumn align="right">{t('bookImport:shops.returns')}</TableColumn>
                <TableColumn align="right">{t('bookImport:shops.tax')}</TableColumn>
              </tr>
            </TableHeader>
            <TableBody>
              {shop.months.map((m) => (
                <TableRow key={m.month}>
                  <TableCell>{formatMonth(m.month, htmlLang(i18n.language))}</TableCell>
                  <TableCell kind="money">{formatMoney(m.sales)}</TableCell>
                  <TableCell kind="money">{formatMoney(m.returned)}</TableCell>
                  <TableCell kind="money">{formatMoney(m.tax)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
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
        <CardSkeleton className="h-24" />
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
