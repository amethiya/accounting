import type { AllocationTargetType, BankingDocumentDetail, OpenItem } from '@books/shared';
import { useEffect, useMemo, useState } from 'react';

import {
  AdvanceBadge,
  AllocationGrid,
  allocatedTotal,
  allocationKey,
  filledAllocationKeys,
  liveAmount,
  onAccountOf,
  oldestFirst,
  typedAmount,
  useInvalidateBanking,
  useOpenItems,
} from '../../../entities/banking-document/index.js';
import type { AllocationAmounts, FormErrors } from '../../../entities/banking-document/index.js';
import { reallocateBankingDocument } from '../../../shared/api/banking.js';
import type { BankingKind } from '../../../shared/api/banking.js';
import { encodeFieldIssue, translateApiError, useBankingTranslation } from '../../../shared/i18n/index.js';
import { absMoney, compareMoney, formatMoney, isPositiveMoney, subMoney, sumMoney } from '../../../shared/lib/money.js';
import { Alert, Button, Can, Drawer, Skeleton, toast } from '../../../shared/ui/index.js';

export interface ReallocateBankingActionProps {
  kind: BankingKind;
  document: BankingDocumentDetail;
  onReallocated: () => void;
  /** The server says the document moved on (a version conflict): the page reloads it. */
  onStale: () => void;
}

/**
 * "Change allocation" on a posted receipt or payment from a party (`banking.edit`, T-1611 D6): opens the allocation grid alone, saves
 * the whole new set through `PUT .../allocations` after a confirmation that lists before and after. The voucher is untouched; what
 * stays on account is shown with the advance badge for a receipt.
 */
export function ReallocateBankingAction({ kind, document: doc, onReallocated, onStale }: ReallocateBankingActionProps) {
  const { t } = useBankingTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Can permission="banking.edit">
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {t('banking:actions.changeAllocation')}
      </Button>
      {open ? <ReallocateDialog kind={kind} document={doc} onOpenChange={setOpen} onReallocated={onReallocated} onStale={onStale} /> : null}
    </Can>
  );
}

export function ReallocateDialog({ kind, document: doc, onOpenChange, onReallocated, onStale }: ReallocateBankingActionProps & { onOpenChange: (open: boolean) => void }) {
  const { t } = useBankingTranslation();
  const invalidate = useInvalidateBanking();
  const partyId = doc.counterparty?.kind === 'party' ? doc.counterparty.id : null;
  const direction = doc.docType === 'payment' ? 'payment' : 'receipt';
  const items = useOpenItems(partyId, direction, doc.id);
  // The server's open list holds back this document's own settlements (and only a draft's holds are freed), so for every allocation
  // the document holds the target's balance is put back to what it was before this document: the open balance (or, when the target
  // has dropped out of the list, its current balance) plus the allocation; a refund row goes the other way.
  const rows = useMemo<OpenItem[]>(() => {
    const open = items.data?.items ?? [];
    const rest = open.filter((o) => !doc.allocations.some((a) => a.targetType === o.targetType && a.targetId === o.targetId));
    const own: OpenItem[] = doc.allocations.map((a) => {
      const found = open.find((o) => o.targetType === a.targetType && o.targetId === a.targetId);
      const base = found ? found.balance : a.currentBalance;
      const before = a.effect === 'refund' ? subMoney(base, a.amount) : sumMoney([base, a.amount]);
      return {
        targetType: a.targetType,
        targetId: a.targetId,
        number: a.number,
        date: a.date,
        dueDate: found?.dueDate ?? null,
        overdueDays: found?.overdueDays ?? 0,
        partyAmount: found?.partyAmount ?? before,
        adjustments: found?.adjustments ?? '0.00',
        settled: found?.settled ?? '0.00',
        refunded: found?.refunded ?? '0.00',
        balance: before,
        pendingAllocated: found?.pendingAllocated ?? '0.00',
        status: a.status,
        effect: a.effect,
      };
    });
    return [...own, ...rest].sort((x, y) => (x.date === y.date ? x.number.localeCompare(y.number, 'en', { numeric: true }) : x.date < y.date ? -1 : 1));
  }, [items.data, doc.allocations]);
  const initial = useMemo(() => {
    const out: AllocationAmounts = {};
    for (const a of doc.allocations) out[allocationKey(a.targetType, a.targetId)] = a.amount;
    return out;
  }, [doc.allocations]);
  const [amounts, setAmounts] = useState<AllocationAmounts>(initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const idBase = `realloc-${doc.id}`;

  useEffect(() => setAmounts(initial), [initial]);

  const keys = filledAllocationKeys(amounts, rows);
  const total = allocatedTotal(amounts);
  const onAccount = onAccountOf(doc.amount, amounts);
  const advance = doc.docType === 'receipt' && isPositiveMoney(onAccount);

  function review() {
    const next: FormErrors = {};
    for (const key of keys) {
      const row = rows.find((r) => allocationKey(r.targetType, r.targetId) === key);
      const text = typedAmount(amounts[key] ?? '');
      if (text === null) next[`alloc.${key}`] = encodeFieldIssue({ code: 'MONEY_FORMAT_INVALID' });
      else if (row && compareMoney(text, absMoney(row.balance)) === 1) next[`alloc.${key}`] = encodeFieldIssue({ code: 'TOO_LARGE', params: { max: formatMoney(absMoney(row.balance)) } });
    }
    if (compareMoney(total, doc.amount) === 1) next['allocations'] = encodeFieldIssue({ code: 'TOO_LARGE', params: { max: formatMoney(doc.amount) } });
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setBanner(null);
    setConfirming(true);
  }

  async function save() {
    setBusy(true);
    setBanner(null);
    try {
      await reallocateBankingDocument(
        kind,
        doc.id,
        doc.version,
        keys.map((key) => {
          const [targetType, targetId] = key.split(':') as [AllocationTargetType, string];
          return { targetType, targetId, amount: typedAmount(amounts[key] ?? '') ?? liveAmount(amounts[key] ?? '') };
        }),
      );
      toast({ tone: 'success', title: t('banking:toast.reallocated') });
      void invalidate();
      onOpenChange(false);
      onReallocated();
    } catch (error) {
      setConfirming(false);
      setBanner(translateApiError(error));
      onStale();
    } finally {
      setBusy(false);
    }
  }

  const numberOf = (key: string): string => rows.find((r) => allocationKey(r.targetType, r.targetId) === key)?.number ?? doc.allocations.find((a) => allocationKey(a.targetType, a.targetId) === key)?.number ?? '';

  const footer = (
    <div className="flex flex-col-reverse gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-end sm:px-6 [&_button]:w-full sm:[&_button]:w-auto">
      <Button type="button" variant="secondary" onClick={() => (confirming ? setConfirming(false) : onOpenChange(false))} disabled={busy}>
        {confirming ? t('banking:actions.back') : t('common:actions.cancel')}
      </Button>
      {confirming ? (
        <Button type="button" loading={busy} onClick={() => void save()}>
          {t('banking:reallocate.confirm')}
        </Button>
      ) : (
        <Button type="button" onClick={review} disabled={items.isLoading || Boolean(items.error)}>
          {t('banking:reallocate.review')}
        </Button>
      )}
    </div>
  );

  return (
    <Drawer
      open
      size="lg"
      onOpenChange={(next) => !busy && onOpenChange(next)}
      title={confirming ? t('banking:reallocate.confirmTitle') : t('banking:reallocate.title', { number: doc.number ?? '' })}
      description={confirming ? t('banking:reallocate.confirmBody') : t('banking:reallocate.body', { amount: formatMoney(doc.amount) })}
      footer={footer}
    >
      <div className="flex flex-col gap-4">
        {banner ? <Alert tone="danger" title={banner} /> : null}
        {confirming ? (
          <div className="grid gap-3 text-sm md:grid-cols-2">
            <section aria-label={t('banking:reallocate.before')} className="rounded-md border border-border bg-surface p-3">
              <p className="mb-1 font-medium text-text">{t('banking:reallocate.before')}</p>
              <ul className="flex flex-col gap-0.5">
                {doc.allocations.length === 0 ? <li className="text-text-muted">{t('banking:confirmPost.noAllocations')}</li> : null}
                {doc.allocations.map((a) => (
                  <li key={a.id} className="flex justify-between gap-2">
                    <span>{a.number}</span>
                    <span className="tabular-nums">{formatMoney(a.amount)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 flex justify-between gap-2 text-text-muted">
                <span>{t('banking:confirmPost.onAccount')}</span>
                <span className="tabular-nums">{formatMoney(doc.onAccountAmount)}</span>
              </p>
            </section>
            <section aria-label={t('banking:reallocate.after')} className="rounded-md border border-border bg-surface p-3">
              <p className="mb-1 font-medium text-text">{t('banking:reallocate.after')}</p>
              <ul className="flex flex-col gap-0.5">
                {keys.length === 0 ? <li className="text-text-muted">{t('banking:confirmPost.noAllocations')}</li> : null}
                {keys.map((key) => (
                  <li key={key} className="flex justify-between gap-2">
                    <span>{numberOf(key)}</span>
                    <span className="tabular-nums">{formatMoney(liveAmount(amounts[key] ?? ''))}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-text-muted">{t('banking:confirmPost.onAccount')}</span>
                <span className="flex items-center gap-2">
                  <span className="tabular-nums">{formatMoney(onAccount)}</span>
                  {advance ? <AdvanceBadge /> : null}
                </span>
              </p>
            </section>
            <p className="text-xs text-text-muted md:col-span-2">{t('banking:reallocate.voucherUnchanged')}</p>
          </div>
        ) : items.isLoading ? (
          <div className="flex flex-col gap-2" aria-busy="true">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : items.error ? (
          <Alert tone="danger" title={translateApiError(items.error)} />
        ) : rows.length === 0 ? (
          <p className="text-sm text-text-muted">{t('banking:allocation.empty')}</p>
        ) : (
          <>
            <div className="overflow-hidden rounded-md border border-border bg-surface">
              <AllocationGrid
                items={rows}
                amounts={amounts}
                onChange={(key, value) => {
                  setAmounts((prev) => ({ ...prev, [key]: value }));
                  setErrors((prev) => ({ ...prev, [`alloc.${key}`]: '', allocations: '' }));
                }}
                errors={errors}
                idBase={idBase}
                stacked
                onAllocateOldest={() => setAmounts(oldestFirst(doc.amount, rows))}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setAmounts(oldestFirst(doc.amount, rows))}>
                  {t('banking:allocation.oldestFirst')}
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setAmounts({})}>
                  {t('banking:allocation.clear')}
                </Button>
              </div>
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <span className="text-text-muted">
                  {t('banking:footer.allocated')} <span className="font-medium tabular-nums text-text">{formatMoney(total)}</span>
                </span>
                <span className="flex items-center gap-2 text-text-muted">
                  {t('banking:footer.onAccount')} <span className="font-medium tabular-nums text-text">{formatMoney(onAccount)}</span>
                  {advance ? <AdvanceBadge /> : null}
                </span>
              </p>
            </div>
            {errors['allocations'] ? <p className="text-sm text-danger">{t('banking:allocation.exceedsAmount', { amount: formatMoney(doc.amount) })}</p> : null}
          </>
        )}
      </div>
    </Drawer>
  );
}
