import type { PurchaseConversionBody, PurchaseDocumentDetail } from '@books/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { PurchaseSupplierCombobox, useInvalidatePurchase } from '../../../entities/purchase-document/index.js';
import type { PurchaseSupplierOption } from '../../../entities/purchase-document/index.js';
import { createPurchaseConversion, getConversionCandidates, purchaseKeys } from '../../../shared/api/purchase.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { stateName, translateApiError, usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { newIdempotencyKey } from '../../../shared/lib/idempotency.js';
import { formatQuantity } from '../../../shared/lib/money.js';
import { Alert, ApiErrorState, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input, Skeleton } from '../../../shared/ui/index.js';

const QUANTITY = /^\d+(\.\d{1,4})?$/;
/** True when a decimal string has any non-zero digit. Quantities stay strings; nothing is parsed into a number. */
const isPositive = (value: string): boolean => /[1-9]/.test(value);

export interface ConvertPurchaseOrdersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Fixed when the dialog starts from one order ("Create bill"); otherwise the user picks the supplier. */
  supplier?: { id: string; name: string } | undefined;
  /** The order that starts selected. */
  initialOrderId?: string | undefined;
  /** Called with the new bill draft; the page navigates to it. */
  onCreated: (result: { document: PurchaseDocumentDetail; orders: number }) => void;
}

/**
 * "Create bill" and "Bill from orders" (T-1413 D5, Q-PUR-17 A). Supplier, then the supplier's open orders (only orders of
 * one place of supply can be billed together; the others are disabled and say why), then the lines with the remaining
 * quantity prefilled and editable (0 leaves a line out). Posts to `/purchase/conversions`; the answer is a bill draft where
 * the user types the supplier's bill number and date.
 */
export function ConvertPurchaseOrdersDialog({ open, onOpenChange, supplier: fixedSupplier, initialOrderId, onCreated }: ConvertPurchaseOrdersDialogProps) {
  const { t } = usePurchaseTranslation();
  const companyKey = useCompanyKey();
  const invalidate = useInvalidatePurchase();
  const [picked, setPicked] = useState<PurchaseSupplierOption | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const supplierId = fixedSupplier?.id ?? picked?.id ?? null;

  const candidates = useQuery({
    queryKey: purchaseKeys.candidates(companyKey, supplierId ?? ''),
    queryFn: ({ signal }) => getConversionCandidates(supplierId as string, signal),
    enabled: open && supplierId !== null && companyKey !== '',
    staleTime: 0,
  });
  const orders = useMemo(
    () => (candidates.data?.sources ?? []).map((o) => ({ ...o, lines: o.lines.filter((l) => isPositive(l.remaining)) })).filter((o) => o.lines.length > 0),
    [candidates.data],
  );

  const toggle = useCallback((id: string, on: boolean) => {
    const order = orders.find((o) => o.id === id);
    if (!order) return;
    setSelected((prev) => (on ? [...prev, id] : prev.filter((x) => x !== id)));
    setQuantities((prev) => {
      const next = { ...prev };
      for (const line of order.lines) {
        if (on) next[line.lineId] = line.remaining;
        else delete next[line.lineId];
      }
      return next;
    });
  }, [orders]);

  const preselected = useRef(false);

  // A fresh open starts clean; the starting order is selected once its supplier's candidates arrive.
  useEffect(() => {
    if (open) {
      setSelected([]);
      setQuantities({});
      setError(null);
      setPicked(null);
      preselected.current = false;
    }
  }, [open]);
  useEffect(() => {
    if (!open || !initialOrderId || preselected.current) return;
    const start = orders.find((o) => o.id === initialOrderId);
    if (start) {
      preselected.current = true;
      toggle(start.id, true);
    }
  }, [orders, open, initialOrderId, toggle]);

  const selectedOrders = orders.filter((o) => selected.includes(o.id));
  const pos = selectedOrders[0]?.placeOfSupply ?? null;

  const quantityErrors = new Map<string, string>();
  for (const order of selectedOrders) {
    for (const line of order.lines) {
      const q = (quantities[line.lineId] ?? '').trim();
      if (q !== '' && !QUANTITY.test(q)) quantityErrors.set(line.lineId, t('purchase:convert.invalidQuantity'));
    }
  }
  const sources = selectedOrders
    .map((order) => ({
      documentId: order.id,
      lines: order.lines
        .filter((l) => isPositive((quantities[l.lineId] ?? '').trim()) && QUANTITY.test((quantities[l.lineId] ?? '').trim()))
        .map((l) => ({ lineId: l.lineId, quantity: (quantities[l.lineId] ?? '').trim() })),
    }))
    .filter((s) => s.lines.length > 0);
  const canSubmit = sources.length > 0 && quantityErrors.size === 0;

  const mutation = useMutation({
    mutationFn: () => createPurchaseConversion({ sources } satisfies PurchaseConversionBody, newIdempotencyKey()),
  });
  async function submit() {
    setError(null);
    try {
      const result = await mutation.mutateAsync();
      void invalidate();
      onOpenChange(false);
      onCreated({ document: result.document, orders: sources.length });
    } catch (e) {
      setError(translateApiError(e));
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !mutation.isPending && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('purchase:convert.title')}</DialogTitle>
          <DialogDescription>{t('purchase:convert.description')}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium text-text">{t('purchase:convert.supplier')}</span>
          {fixedSupplier ? (
            <p className="text-sm text-text">{fixedSupplier.name}</p>
          ) : (
            <PurchaseSupplierCombobox
              value={picked}
              onChange={(next) => {
                setPicked(next);
                setSelected([]);
                setQuantities({});
              }}
              placeholder={t('purchase:convert.pickSupplier')}
              aria-label={t('purchase:convert.supplier')}
              clearable
            />
          )}
        </div>

        {supplierId === null ? null : candidates.error ? (
          <ApiErrorState error={candidates.error} onRetry={() => void candidates.refetch()} what={t('purchase:order.what')} />
        ) : candidates.isLoading ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label={t('purchase:convert.loading')}>
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : orders.length === 0 ? (
          <p className="text-sm text-text-muted">{t('purchase:convert.none')}</p>
        ) : (
          <>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium text-text">{t('purchase:convert.orders')}</legend>
              {orders.map((order) => {
                const checked = selected.includes(order.id);
                const blocked = !checked && pos !== null && order.placeOfSupply !== pos;
                return (
                  <label
                    key={order.id}
                    title={blocked ? t('purchase:convert.mixedPos') : undefined}
                    className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-border px-3 py-2 text-sm ${blocked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={blocked}
                      aria-label={t('purchase:convert.selectOrder', { number: order.number ?? '' })}
                      onChange={(e) => toggle(order.id, e.target.checked)}
                      className="h-4 w-4 accent-primary"
                    />
                    <span className="font-medium tabular-nums">
                      {t('purchase:convert.orderRow', {
                        number: order.number ?? '',
                        date: formatDate(order.date),
                      })}
                    </span>
                    <span className="text-text-muted">
                      {t('purchase:convert.placeOfSupply', {
                        state: stateName(t, order.placeOfSupply),
                      })}
                    </span>
                    <span className="text-text-muted">{t('purchase:convert.remainingLines', { count: order.lines.length })}</span>
                    {blocked ? <span className="text-xs text-warning">{t('purchase:convert.mixedPos')}</span> : null}
                  </label>
                );
              })}
            </fieldset>

            {selectedOrders.length > 0 ? (
              <section className="flex flex-col gap-2" aria-label={t('purchase:convert.linesTitle')}>
                <p className="text-sm font-medium text-text">{t('purchase:convert.linesTitle')}</p>
                <p className="text-xs text-text-muted">{t('purchase:convert.linesBody')}</p>
                <div className="overflow-x-auto rounded-md border border-border bg-surface">
                  <table className="w-full min-w-[34rem] border-collapse text-sm">
                    <thead className="bg-header text-xs font-semibold text-header-foreground">
                      <tr>
                        <th scope="col" className="px-2 py-1 text-left font-medium">
                          {t('purchase:convert.col.order')}
                        </th>
                        <th scope="col" className="px-2 py-1 text-left font-medium">
                          {t('purchase:convert.col.item')}
                        </th>
                        <th scope="col" className="px-2 py-1 text-right font-medium">
                          {t('purchase:convert.col.ordered')}
                        </th>
                        <th scope="col" className="px-2 py-1 text-right font-medium">
                          {t('purchase:convert.col.remaining')}
                        </th>
                        <th scope="col" className="w-32 px-2 py-1 text-right font-medium">
                          {t('purchase:convert.col.quantity')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedOrders.flatMap((order) =>
                        order.lines.map((line) => (
                          <tr key={line.lineId} className="border-t border-border align-top">
                            <td className="px-2 py-1 tabular-nums">{order.number}</td>
                            <td className="px-2 py-1">{line.item.name}</td>
                            <td className="px-2 py-1 text-right tabular-nums">{formatQuantity(line.quantity)}</td>
                            <td className="px-2 py-1 text-right tabular-nums">{formatQuantity(line.remaining)}</td>
                            <td className="px-2 py-1">
                              <Input
                                inputMode="decimal"
                                value={quantities[line.lineId] ?? ''}
                                autoComplete="off"
                                className="h-8 text-right tabular-nums"
                                aria-label={t('purchase:convert.quantityOf', {
                                  n: line.lineNo,
                                  order: order.number ?? '',
                                })}
                                aria-invalid={quantityErrors.has(line.lineId)}
                                onChange={(e) =>
                                  setQuantities((prev) => ({
                                    ...prev,
                                    [line.lineId]: e.target.value,
                                  }))
                                }
                              />
                              {quantityErrors.get(line.lineId) ? <span className="text-xs text-danger">{quantityErrors.get(line.lineId)}</span> : null}
                            </td>
                          </tr>
                        )),
                      )}
                    </tbody>
                  </table>
                </div>
                {!canSubmit && quantityErrors.size === 0 ? <p className="text-xs text-text-muted">{t('purchase:convert.nothingToBill')}</p> : null}
              </section>
            ) : null}
          </>
        )}

        {error ? <Alert tone="danger" title={error} /> : null}
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" loading={mutation.isPending} disabled={!canSubmit} onClick={() => void submit()}>
            {t('purchase:convert.submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
