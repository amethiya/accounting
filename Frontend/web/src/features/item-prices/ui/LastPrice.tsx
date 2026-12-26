import { lineRateInUnit, type PriceHistoryRow } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { getPurchasePriceHistory, purchaseKeys } from '../../../shared/api/purchase.js';
import { getSalesPriceHistory, salesKeys } from '../../../shared/api/sales.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney, formatQuantity } from '../../../shared/lib/money.js';
import { ApiErrorState, Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '../../../shared/ui/index.js';

export interface LastPriceProps {
  side: 'sales' | 'purchase';
  item: { id: string; name: string };
  party: { id: string; name: string } | null;
  companyId?: string | undefined;
  /** Prices on the bill being typed include tax; a last price typed the other way is shown but not filled in. */
  pricesIncludeTax: boolean;
  /** How many of the item's own unit the line's unit holds; an older price for another unit is worked out for this one. */
  unitFactor?: string | undefined;
  /** Fill the rate in by itself, once, when this party has bought or sold the item before. */
  fill: boolean;
  onRate: (rate: string) => void;
  disabled?: boolean | undefined;
}

/** Under a line's rate: what this customer or supplier had last time, and a way to see the older prices (T-6503). */
export function LastPrice({ side, item, party, companyId, pricesIncludeTax, unitFactor = '1', fill, onRate, disabled }: LastPriceProps) {
  const { t } = useAppTranslation('prices');
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  const [open, setOpen] = useState(false);
  const partyId = party?.id ?? '';
  const query = useQuery({
    queryKey: side === 'sales' ? salesKeys.prices(companyKey, item.id, partyId) : purchaseKeys.prices(companyKey, item.id, partyId),
    queryFn: ({ signal }) => (side === 'sales' ? getSalesPriceHistory : getPurchasePriceHistory)(item.id, party?.id ?? null, signal, companyId),
    enabled: companyKey !== '',
    staleTime: 60_000,
  });
  const last = query.data?.last ?? null;
  const rateFor = (row: PriceHistoryRow) => trimRate(Number(row.unitFactor) === Number(unitFactor) ? row.rate : lineRateInUnit(row.rate, row.unitFactor, unitFactor));
  const lastRate = last ? rateFor(last) : '';
  const same = last !== null && last.pricesIncludeTax === pricesIncludeTax;

  // Once for each item and party: a rate the person then types is theirs.
  const filled = useRef('');
  const key = `${item.id}:${partyId}`;
  useEffect(() => {
    if (!fill || !last || !same || filled.current === key) return;
    filled.current = key;
    onRate(lastRate);
  }, [fill, last, lastRate, same, key, onRate]);

  if (!query.data || (query.data.rows.length === 0 && !last)) return null;
  return (
    <>
      <button
        type="button"
        tabIndex={-1}
        onClick={() => setOpen(true)}
        className="self-end rounded-sm text-right text-xs font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {last ? t('last', { rate: formatMoney(lastRate) }) : t('older')}
      </button>
      {open ? (
        <Dialog open onOpenChange={setOpen}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
            <DialogHeader>
              <DialogTitle>{t('title', { item: item.name })}</DialogTitle>
              <DialogDescription>{t(side === 'sales' ? 'soldBody' : 'boughtBody')}</DialogDescription>
            </DialogHeader>
            {query.isError ? (
              <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('what')} />
            ) : (
              <Prices
                side={side}
                rows={last && !query.data.rows.some((r) => r.documentId === last.documentId) ? [last, ...query.data.rows] : query.data.rows}
                partyId={partyId}
                onUse={
                  disabled
                    ? undefined
                    : (row) => {
                        onRate(rateFor(row));
                        setOpen(false);
                      }
                }
                pricesIncludeTax={pricesIncludeTax}
              />
            )}
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

/** `120.5000` reads and types better as `120.50`. */
const trimRate = (rate: string): string => rate.replace(/(\.\d\d)(\d*?)0+$/, '$1$2');

interface PricesProps {
  side: 'sales' | 'purchase';
  rows: PriceHistoryRow[];
  partyId: string;
  pricesIncludeTax: boolean;
  onUse?: ((row: PriceHistoryRow) => void) | undefined;
}

function Prices({ side, rows, partyId, pricesIncludeTax, onUse }: PricesProps) {
  const { t } = useAppTranslation('prices');
  return (
    <div className="overflow-x-auto">
      <Table bare density="compact" maxHeight="none">
        <TableHeader>
          <tr>
            <TableColumn>{t('date')}</TableColumn>
            <TableColumn>{t('bill')}</TableColumn>
            <TableColumn>{t(side === 'sales' ? 'customer' : 'supplier')}</TableColumn>
            <TableColumn align="right">{t('quantity')}</TableColumn>
            <TableColumn align="right">{t('rate')}</TableColumn>
            <TableColumn align="right">{t('discount')}</TableColumn>
            {onUse ? (
              <TableColumn>
                <span className="sr-only">{t('use')}</span>
              </TableColumn>
            ) : null}
          </tr>
        </TableHeader>
        <TableBody>
          {rows.map((r, i) => (
            <TableRow key={`${r.documentId}-${i}`} className={r.partyId === partyId ? 'bg-primary-subtle' : undefined}>
              <TableCell className="whitespace-nowrap">{formatDate(r.date)}</TableCell>
              <TableCell className="whitespace-nowrap">{r.number}</TableCell>
              <TableCell>{r.partyName}</TableCell>
              <TableCell kind="money">
                {formatQuantity(r.quantity)} {r.unit}
              </TableCell>
              <TableCell kind="money">
                {formatMoney(r.rate)}
                {r.pricesIncludeTax === pricesIncludeTax ? null : <span className="block text-xs text-text-muted">{t(r.pricesIncludeTax ? 'withTax' : 'withoutTax')}</span>}
              </TableCell>
              <TableCell kind="money">{r.discountValue && Number(r.discountValue) > 0 ? (r.discountKind === 'percent' ? `${formatQuantity(r.discountValue)}%` : formatMoney(r.discountValue)) : '—'}</TableCell>
              {onUse ? (
                <TableCell>
                  <Button type="button" size="sm" variant="outline" onClick={() => onUse(r)} aria-label={t('useOf', { rate: formatMoney(r.rate), number: r.number })}>
                    {t('use')}
                  </Button>
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
