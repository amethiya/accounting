import type { ItemLedgerResponse } from '@books/shared';
import { Link } from 'react-router-dom';

import { stockDocumentPath, QuantityCell, useItemLedger } from '../../../entities/stock/index.js';
import { ApiError } from '../../../shared/api/client.js';
import type { ItemLedgerParams } from '../../../shared/api/inventory.js';
import { enumLabel, translateFieldIssue, useInventoryTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney, formatRate } from '../../../shared/lib/money.js';
import { usePageCrumb } from '../../../shared/lib/page-crumb.js';
import { Alert, ApiErrorState, EmptyState, FadeIn, Pagination, Skeleton, StatusChip } from '../../../shared/ui/index.js';

export interface ItemStockLedgerProps {
  itemId: string;
  params: ItemLedgerParams;
  /** False while the page holds a range the server would refuse (spanning two financial years). */
  enabled: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}

type Balance = ItemLedgerResponse['opening'];

const LINK_CLASS =
  'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** The first `DATE_RANGE_INVALID` issue on `from` or `to`, if the server refused the range. */
function rangeIssue(error: unknown) {
  if (!(error instanceof ApiError)) return undefined;
  for (const field of ['from', 'to']) {
    const issue = error.fieldIssues?.[field]?.find((i) => i.code === 'DATE_RANGE_INVALID');
    if (issue) return issue;
  }
  return undefined;
}

/**
 * One item's movement ledger (T-1207 D4): opening and closing, every movement with its running
 * balance, and, from page 2, an "Opening for this page" row so the balance column reads on.
 * The cost columns exist only when the response says `valuesVisible` (D2).
 */
export function ItemStockLedger({ itemId, params, enabled, onPageChange, onPageSizeChange }: ItemStockLedgerProps) {
  const { t } = useInventoryTranslation();
  const query = useItemLedger(itemId, params, enabled);
  usePageCrumb(query.data?.item.name);

  if (!enabled) return null;

  const issue = rangeIssue(query.error);
  if (issue) {
    return (
      <Alert
        tone="danger"
        title={translateFieldIssue(issue, undefined)}
        description={t('inventory:ledger.rangeHint')}
      />
    );
  }
  if (query.error) {
    return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('inventory:ledger.what')} />;
  }
  if (query.isLoading || !query.data) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  const { item, method, opening, openingForPage, rows, closing, page, pageSize, total, valuesVisible } = query.data;
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
  const balanceValue = (b: Balance) => (valuesVisible && b.value !== null ? formatMoney(b.value) : null);

  return (
    <FadeIn className="flex flex-col gap-3">
      <div className="grid gap-4 rounded-lg border border-border bg-surface p-5 shadow-card sm:grid-cols-3 sm:divide-x sm:divide-border">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium uppercase tracking-wide text-text-muted">{t('inventory:ledger.item')}</span>
          <span className="text-xl font-semibold" data-testid="ledger-item">
            {item.name}
          </span>
          <span className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
            {item.code ? <span>{item.code}</span> : null}
            <span>{item.unit}</span>
            {valuesVisible ? <StatusChip tone="info">{enumLabel(t, 'valuationMethod', method)}</StatusChip> : null}
          </span>
        </div>
        <div className="flex flex-col gap-1 sm:pl-4">
          <span className="text-xs font-medium uppercase tracking-wide text-text-muted">{t('inventory:ledger.opening')}</span>
          <span className="text-2xl font-semibold tabular-nums" data-testid="ledger-opening">
            <QuantityCell value={opening.quantity} unit={item.unit} />
          </span>
          {balanceValue(opening) ? <span className="text-sm tabular-nums text-text-muted">{balanceValue(opening)}</span> : null}
        </div>
        <div className="flex flex-col gap-1 sm:pl-4">
          <span className="text-xs font-medium uppercase tracking-wide text-text-muted">{t('inventory:ledger.closing')}</span>
          <span className="text-2xl font-semibold tabular-nums" data-testid="ledger-closing">
            <QuantityCell value={closing.quantity} unit={item.unit} />
          </span>
          {balanceValue(closing) ? <span className="text-sm tabular-nums text-text-muted">{balanceValue(closing)}</span> : null}
        </div>
      </div>

      {rows.length === 0 && page === 1 ? (
        <EmptyState title={t('inventory:ledger.empty.title')} description={t('inventory:ledger.empty.body')} />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-surface shadow-card">
          <table className="w-full min-w-[48rem] border-collapse text-sm">
            <caption className="sr-only">{t('inventory:ledger.caption', { name: item.name })}</caption>
            <thead className="bg-surface-muted text-xs uppercase tracking-wide text-text-muted">
              <tr>
                <th scope="col" className="sticky left-0 z-[1] w-28 bg-surface-muted px-3 py-2 text-left font-medium">
                  {t('inventory:ledger.col.date')}
                </th>
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  {t('inventory:ledger.col.document')}
                </th>
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  {t('inventory:ledger.col.kind')}
                </th>
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  {t('inventory:ledger.col.godown')}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  {t('inventory:ledger.col.in')}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  {t('inventory:ledger.col.out')}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  {t('inventory:ledger.col.balance')}
                </th>
                {valuesVisible ? (
                  <>
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      {t('inventory:ledger.col.unitCost')}
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      {t('inventory:ledger.col.inValue')}
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      {t('inventory:ledger.col.outValue')}
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      {t('inventory:ledger.col.balanceValue')}
                    </th>
                  </>
                ) : null}
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-border bg-surface-muted text-text-muted" data-testid="ledger-page-opening">
                <th scope="row" colSpan={6} className="sticky left-0 z-[1] bg-surface-muted px-3 py-2 text-left font-medium">
                  {page === 1 ? t('inventory:ledger.openingRow') : t('inventory:ledger.openingForPage')}
                </th>
                <td className="px-3 py-2 text-right tabular-nums">
                  <QuantityCell value={page === 1 ? opening.quantity : openingForPage.quantity} />
                </td>
                {valuesVisible ? (
                  <>
                    <td colSpan={3} />
                    <td className="px-3 py-2 text-right tabular-nums">
                      {balanceValue(page === 1 ? opening : openingForPage)}
                    </td>
                  </>
                ) : null}
              </tr>
              {rows.map((row, index) => {
                const path = stockDocumentPath(row.documentType, row.documentId);
                const number = row.documentNumber ?? '';
                return (
                  <tr key={row.movementId ?? `${row.date}-${index}`} className="border-t border-border hover:bg-surface-muted">
                    <td className="sticky left-0 z-[1] bg-surface px-3 py-2 tabular-nums whitespace-nowrap">{formatDate(row.date)}</td>
                    <td className="px-3 py-2">
                      {path && number ? (
                        <Link to={path} className={LINK_CLASS}>
                          {number}
                        </Link>
                      ) : (
                        number
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {row.kind ? enumLabel(t, 'stockMovementKind', row.kind) : t('inventory:ledger.kind.opening')}
                    </td>
                    <td className="px-3 py-2">{row.godownName}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {/[1-9]/.test(row.inQty) ? <QuantityCell value={row.inQty} className="text-success" /> : '—'}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {/[1-9]/.test(row.outQty) ? <QuantityCell value={row.outQty} className="text-danger" /> : '—'}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      <QuantityCell value={row.balanceQty} />
                    </td>
                    {valuesVisible ? (
                      <>
                        <td className="px-3 py-2 text-right tabular-nums">{row.unitCost === null ? '' : formatRate(row.unitCost)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{row.inValue === null ? '' : formatMoney(row.inValue)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{row.outValue === null ? '' : formatMoney(row.outValue)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {row.balanceValue === null ? '' : formatMoney(row.balanceValue)}
                        </td>
                      </>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="border-t-2 border-border-strong bg-surface-muted font-semibold">
              <tr>
                <th scope="row" colSpan={6} className="sticky left-0 z-[1] bg-surface-muted px-3 py-2 text-left">
                  {t('inventory:ledger.closingRow')}
                </th>
                <td className="px-3 py-2 text-right tabular-nums">
                  <QuantityCell value={closing.quantity} />
                </td>
                {valuesVisible ? (
                  <>
                    <td colSpan={3} />
                    <td className="px-3 py-2 text-right tabular-nums">{balanceValue(closing)}</td>
                  </>
                ) : null}
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <Pagination
        page={page}
        pageSize={pageSize}
        total={total}
        totalPages={totalPages}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
      />
    </FadeIn>
  );
}
