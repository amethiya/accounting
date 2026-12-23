import type { ConversionBody } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { useConversionCandidates, useInvalidateSales } from '../../../entities/sales-document/index.js';
import { convertSalesDocuments } from '../../../shared/api/sales.js';
import type { SalesWrite } from '../../../shared/api/sales.js';
import { translateApiError, useSalesTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { compareMoney, formatQuantity, normalizeDecimalInput } from '../../../shared/lib/money.js';
import {
  Alert,
  Button,
  DecimalField,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Skeleton,
} from '../../../shared/ui/index.js';

export type ConversionTarget = ConversionBody['targetType'];

export interface ConvertSalesDocumentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetType: ConversionTarget;
  /** The customer the sources belong to: read from the sources themselves, never typed in. */
  customerId: string;
  /** The issued documents being converted (one, or several challans of one customer). */
  sourceIds: readonly string[];
  /** A quotation past its valid-until date: the dialog shows the `SALES_QUOTATION_EXPIRED` warning. */
  expiredOn?: string | null | undefined;
  /** The new draft was created: the caller opens it. */
  onConverted: (result: SalesWrite) => void;
}

const isPositive = (v: string): boolean => /[1-9]/.test(v);

/**
 * The conversion dialog (T-1312 D5): lists the source lines with the remaining quantity prefilled and editable (0
 * removes the line), then `POST /sales/conversions` and hands the new draft to the caller. A quantity above the
 * remaining is allowed here, with a warning; the draft carries it and the server blocks it at issue or post (T-1304 D8).
 */
export function ConvertSalesDocumentDialog({ open, onOpenChange, targetType, customerId, sourceIds, expiredOn, onConverted }: ConvertSalesDocumentDialogProps) {
  const { t } = useSalesTranslation();
  const invalidate = useInvalidateSales();
  const candidates = useConversionCandidates(targetType, open ? customerId : null);
  const sources = useMemo(() => (candidates.data?.sources ?? []).filter((s) => sourceIds.includes(s.id)), [candidates.data, sourceIds]);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({ mutationFn: (body: ConversionBody) => convertSalesDocuments(body) });

  // Prefill every line with its remaining quantity whenever the candidates (re)load.
  useEffect(() => {
    if (!open) return;
    const next: Record<string, string> = {};
    for (const source of sources) for (const line of source.lines) next[line.lineId] = isPositive(line.remaining) ? line.remaining : '0';
    setQuantities(next);
    setError(null);
  }, [open, sources]);

  const rows = sources.flatMap((source) => source.lines.map((line) => ({ source, line })));
  const chosen = (lineId: string): string | null => {
    const n = normalizeDecimalInput(quantities[lineId] ?? '', 4);
    return n !== null && !n.startsWith('-') && isPositive(n) ? n : null;
  };
  const anyChosen = rows.some(({ line }) => chosen(line.lineId) !== null);

  async function convert() {
    setError(null);
    const body: ConversionBody = {
      targetType,
      sources: sources.flatMap((source) => {
        const lines = source.lines.flatMap((line) => {
          const quantity = chosen(line.lineId);
          return quantity === null ? [] : [{ lineId: line.lineId, quantity }];
        });
        return lines.length > 0 ? [{ documentId: source.id, lines }] : [];
      }),
    };
    try {
      const result = await mutation.mutateAsync(body);
      void invalidate();
      onOpenChange(false);
      onConverted(result);
    } catch (e) {
      setError(translateApiError(e));
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !mutation.isPending && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t(`sales:convert.title.${targetType}`)}</DialogTitle>
          <DialogDescription>{t('sales:convert.body')}</DialogDescription>
        </DialogHeader>
        {expiredOn ? <Alert tone="warning" title={t('sales:warning.SALES_QUOTATION_EXPIRED', { validUntil: formatDate(expiredOn) })} /> : null}
        {candidates.isLoading ? (
          <div className="flex flex-col gap-2" aria-busy="true">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : candidates.error ? (
          <Alert tone="danger" title={translateApiError(candidates.error)} />
        ) : rows.length === 0 ? (
          <Alert tone="info" title={t('sales:convert.nothingLeft')} />
        ) : (
          sources.map((source) => (
            <section key={source.id} aria-label={source.number ?? ''} className="flex min-w-0 flex-col gap-1">
              <p className="text-sm font-medium text-text">
                {source.number ?? t('sales:list.draft')} <span className="font-normal text-text-muted">· {formatDate(source.date)}</span>
              </p>
              <div className="overflow-x-auto rounded-md border border-border bg-surface">
                <table className="w-full min-w-[30rem] border-collapse text-sm">
                  <thead className="bg-header text-xs font-semibold text-header-foreground">
                    <tr>
                      <th scope="col" className="w-10 px-2 py-1 text-center font-medium">
                        {t('sales:entry.grid.number')}
                      </th>
                      <th scope="col" className="px-2 py-1 text-left font-medium">
                        {t('sales:entry.grid.item')}
                      </th>
                      <th scope="col" className="px-2 py-1 text-right font-medium">
                        {t('sales:convert.col.quantity')}
                      </th>
                      <th scope="col" className="px-2 py-1 text-right font-medium">
                        {t('sales:convert.col.remaining')}
                      </th>
                      <th scope="col" className="w-32 px-2 py-1 text-right font-medium">
                        {t('sales:convert.col.convert')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {source.lines.map((line) => {
                      const value = quantities[line.lineId] ?? '';
                      const picked = chosen(line.lineId);
                      const over = picked !== null && compareMoney(picked, line.remaining) === 1;
                      return (
                        <tr key={line.lineId} className="border-t border-border align-top">
                          <td className="px-2 py-1 text-center text-xs tabular-nums text-text-subtle">{line.lineNo}</td>
                          <td className="px-2 py-1">{line.item.name}</td>
                          <td className="px-2 py-1 text-right tabular-nums">{formatQuantity(line.quantity)}</td>
                          <td className="px-2 py-1 text-right tabular-nums">{formatQuantity(line.remaining)}</td>
                          <td className="px-2 py-1">
                            <DecimalField
                              value={value}
                              onChange={(v) => setQuantities((prev) => ({ ...prev, [line.lineId]: v }))}
                              maxDp={4}
                              preview={() => null}
                              aria-label={t('sales:convert.quantityOf', { n: line.lineNo })}
                              className="h-8 py-1 text-sm"
                            />
                            {over ? <span className="mt-0.5 block text-xs text-warning">{t('sales:convert.overRemaining')}</span> : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ))
        )}
        <p className="text-xs text-text-muted">{t('sales:convert.zeroRemoves')}</p>
        {error ? <Alert tone="danger" title={error} /> : null}
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" loading={mutation.isPending} disabled={!anyChosen} onClick={() => void convert()}>
            {t(`sales:convert.confirm.${targetType}`)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
