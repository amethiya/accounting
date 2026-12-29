import type { BankingDocumentDetail, BankingInstrument } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import {
  AllocationGrid,
  allocatedTotal,
  allocationKey,
  bankingServerFormErrors,
  draftFromDocument,
  filledAllocationKeys,
  instrumentsFor,
  liveAmount,
  oldestFirst,
  useInvalidateBanking,
  useSalesOpenInvoices,
  useSalesReceiptDefaults,
  validateBanking,
} from '../../../entities/banking-document/index.js';
import type { AllocationAmounts, BankingDraft, FormErrors } from '../../../entities/banking-document/index.js';
import { useInvalidateReview } from '../../../entities/review-item/index.js';
import { createSalesReceipt, updateSalesReceipt } from '../../../shared/api/banking.js';
import type { BankingWrite, SalesReceiptBody } from '../../../shared/api/banking.js';
import { ApiError } from '../../../shared/api/client.js';
import { submitForReview } from '../../../shared/api/review.js';
import { useInvalidateAccounting } from '../../../shared/hooks/useInvalidateAccounting.js';
import { enumLabel, translateApiError, useBankingTranslation, useFieldErrorText } from '../../../shared/i18n/index.js';
import { todayIso } from '../../../shared/lib/dates.js';
import { newIdempotencyKey } from '../../../shared/lib/idempotency.js';
import { compareMoney } from '../../../shared/lib/money.js';
import { Alert, Button, CardSkeleton, DecimalField, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input, SaveTip, Select, Skeleton, toast } from '../../../shared/ui/index.js';

export interface RecordInvoiceReceiptDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The invoice the receipt is recorded against; its customer is fixed (never typed in). */
  invoice: { id: string; number: string; partyId: string; partyName: string };
  /** Edit mode: the user's own saved receipt (draft or returned). */
  draft?: BankingDocumentDetail | undefined;
}

function Field({ label, error, id, children }: { label: string; error?: string | undefined; id: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-text">
        {label}
      </label>
      {children}
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </div>
  );
}

const emptyDraft = (partyId: string, partyName: string): BankingDraft => ({
  date: todayIso(),
  cashBankLedgerId: '',
  counterparty: { kind: 'party', id: partyId, name: partyName, gstin: null, type: 'customer' },
  amount: '',
  instrument: 'cash',
  chequeNumber: '',
  chequeDate: todayIso(),
  chequeBank: '',
  instrumentReference: '',
  reference: '',
  narration: '',
  allocations: {},
});

/**
 * The Sales User's receipt against an invoice (T-1612 D4, Q-ROLE-10 A, Q-BNK-13 A): received into, date, amount (the balance
 * to start), mode, and the customer's other open invoices with "Allocate oldest first" starting from this one. The whole
 * amount must be allocated. "Save & submit" creates the receipt and sends it to the accountant; it is never posted from here.
 */
export function RecordInvoiceReceiptDialog({ open, onOpenChange, invoice, draft: saved }: RecordInvoiceReceiptDialogProps) {
  const { t } = useBankingTranslation();
  const fieldError = useFieldErrorText();
  const invalidate = useInvalidateBanking();
  const invalidateReview = useInvalidateReview();
  const invalidateAccounting = useInvalidateAccounting();
  const submitMutation = useMutation({
    mutationFn: (input: { documentType: string; documentId: string; documentVersion: number }) => submitForReview(input),
    onSuccess: () => {
      void invalidateReview();
      void invalidateAccounting();
    },
  });
  const baseId = useId();
  const defaultsQuery = useSalesReceiptDefaults(open);
  const invoicesQuery = useSalesOpenInvoices(invoice.partyId, open);
  const ledgers = defaultsQuery.data?.cashBankLedgers ?? [];
  const defaultLedger = defaultsQuery.data?.defaultReceiptLedger?.id ?? ledgers[0]?.id ?? '';

  const [draft, setDraft] = useState<BankingDraft>(() => (saved ? draftFromDocument(saved) : emptyDraft(invoice.partyId, invoice.partyName)));
  const [errors, setErrors] = useState<FormErrors>({});
  const [allocateAll, setAllocateAll] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const version = useRef(saved?.version ?? 0);
  const docId = useRef<string | null>(saved?.id ?? null);
  const idempotencyKey = useRef(newIdempotencyKey());
  const seeded = useRef(false);

  // This invoice first, then the customer's other open invoices in the order the server sends them (oldest first).
  const items = useMemo(() => {
    const all = invoicesQuery.data?.items ?? [];
    return [...all.filter((i) => i.targetId === invoice.id), ...all.filter((i) => i.targetId !== invoice.id)];
  }, [invoicesQuery.data, invoice.id]);

  // Once: preselect the default ledger and, for a new receipt, receive this invoice's whole balance.
  useEffect(() => {
    if (seeded.current || !open || defaultsQuery.isPending || invoicesQuery.isPending) return;
    seeded.current = true;
    setDraft((d) => {
      const next = { ...d, cashBankLedgerId: d.cashBankLedgerId || defaultLedger };
      if (saved) return next;
      const own = items.find((i) => i.targetId === invoice.id);
      if (!own) return next;
      return { ...next, amount: own.balance, allocations: { [allocationKey('sales_invoice', invoice.id)]: own.balance } };
    });
  }, [open, defaultsQuery.isPending, invoicesQuery.isPending, defaultLedger, items, invoice.id, saved]);

  const ledgerKind = ledgers.find((l) => l.id === draft.cashBankLedgerId)?.kind ?? null;
  const instruments = instrumentsFor(ledgerKind);
  const patch = (p: Partial<BankingDraft>) => setDraft((d) => ({ ...d, ...p }));
  const clearError = (...keys: string[]) => {
    setErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !keys.includes(k))));
    setAllocateAll(false);
  };
  const setAllocation = (key: string, amount: string) => {
    patch({ allocations: { ...draft.allocations, [key]: amount } });
    clearError('allocations', `alloc.${key}`);
  };
  const allocateOldest = () => {
    const next: AllocationAmounts = oldestFirst(draft.amount, items);
    patch({ allocations: next });
    clearError('allocations');
    setErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !k.startsWith('alloc.'))));
  };

  const ledgerOptions = ledgers.map((l) => ({ value: l.id, label: `${l.name} · ${t(`banking:entry.ledgerKind.${l.kind}`)}` }));
  const modeOptions = instruments.map((v: BankingInstrument) => ({ value: v, label: enumLabel(t, 'bankingInstrument', v) }));
  const isCheque = draft.instrument === 'cheque';
  const showReference = draft.instrument !== 'cash' && !isCheque;

  /** Validates, then creates or updates the receipt. Null with the errors on screen when something is wrong. */
  async function save(): Promise<BankingWrite | null> {
    setBanner(null);
    const built = validateBanking(draft, { ledgerKind, openItems: items });
    const wholeAmount = compareMoney(allocatedTotal(draft.allocations), liveAmount(draft.amount)) === 0;
    setErrors(built.errors);
    setAllocateAll(!wholeAmount);
    if (!built.body || Object.keys(built.errors).length > 0 || !wholeAmount) {
      setBanner(t('banking:entry.fixErrors'));
      return null;
    }
    setBusy(true);
    try {
      const body = built.body as SalesReceiptBody;
      const result = docId.current ? await updateSalesReceipt(docId.current, body, version.current) : await createSalesReceipt(body, idempotencyKey.current);
      docId.current = result.document.id;
      version.current = result.document.version;
      void invalidate();
      return result;
    } catch (error) {
      if (error instanceof ApiError) {
        const mapped = bankingServerFormErrors(error.fieldIssues, error.reason, error.params, filledAllocationKeys(draft.allocations, items));
        if (Object.keys(mapped).length > 0) setErrors((prev) => ({ ...prev, ...mapped }));
        if (error.reason === 'BANKING_SALES_RECEIPT_RULES' && error.params?.['reason'] === 'not_fully_allocated') setAllocateAll(true);
      }
      setBanner(translateApiError(error));
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft() {
    if (busy) return;
    const result = await save();
    if (!result) return;
    toast({ tone: 'success', title: t('banking:toast.saved') });
    onOpenChange(false);
  }

  async function saveAndSubmit() {
    if (busy) return;
    const result = await save();
    if (!result) return;
    setBusy(true);
    try {
      await submitMutation.mutateAsync({ documentType: 'receipt', documentId: result.document.id, documentVersion: result.document.version });
      toast({ tone: 'success', title: t('banking:payments.dialog.submitted') });
      void invalidate();
      onOpenChange(false);
    } catch (error) {
      // The receipt is saved as a draft and shows in the payments panel with Edit; say why it was not sent.
      toast({ tone: 'danger', title: translateApiError(error) });
      void invalidate();
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  }

  const disabled = busy;
  const loading = defaultsQuery.isPending || invoicesQuery.isPending;
  const loadError = defaultsQuery.error ?? invoicesQuery.error;

  return (
    <Dialog open={open} onOpenChange={(next) => (busy ? undefined : onOpenChange(next))}>
      <DialogContent className="max-h-[100dvh] w-full max-w-3xl overflow-y-auto max-sm:inset-0 max-sm:m-0 max-sm:h-full max-sm:w-full max-sm:max-w-none max-sm:rounded-none">
        <DialogHeader>
          <DialogTitle>{t(saved ? 'banking:payments.dialog.titleEdit' : 'banking:payments.dialog.title', { number: invoice.number })}</DialogTitle>
          <DialogDescription>{t('banking:payments.dialog.body', { customer: invoice.partyName })}</DialogDescription>
        </DialogHeader>

        {banner ? <Alert tone="danger" title={banner} /> : null}
        {loadError ? <Alert tone="danger" title={translateApiError(loadError)} /> : null}

        {loading ? (
          <div className="flex flex-col gap-2" aria-busy="true">
            <Skeleton className="h-9 w-full" />
            <CardSkeleton className="h-24" />
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('banking:entry.receivedInto')} error={fieldError(errors['cashBankLedgerId'])} id={`${baseId}-ledger`}>
                <Select
                  id={`${baseId}-ledger`}
                  options={ledgerOptions}
                  value={draft.cashBankLedgerId}
                  placeholder={t('banking:entry.pickLedger')}
                  disabled={disabled}
                  onValueChange={(v) => {
                    const kind = ledgers.find((l) => l.id === v)?.kind ?? null;
                    patch({ cashBankLedgerId: v, ...(instrumentsFor(kind).includes(draft.instrument) ? {} : { instrument: instrumentsFor(kind)[0] ?? 'cash' }) });
                    clearError('cashBankLedgerId', 'instrument');
                  }}
                  aria-invalid={Boolean(errors['cashBankLedgerId'])}
                />
              </Field>
              <Field label={t('banking:entry.date')} error={fieldError(errors['date'])} id={`${baseId}-date`}>
                <Input id={`${baseId}-date`} type="date" value={draft.date} disabled={disabled} onChange={(e) => (patch({ date: e.target.value }), clearError('date'))} aria-invalid={Boolean(errors['date'])} />
              </Field>
              <Field label={t('banking:entry.amount')} error={fieldError(errors['amount'])} id={`${baseId}-amount`}>
                <DecimalField
                  id={`${baseId}-amount`}
                  value={draft.amount}
                  onChange={(amount) => (patch({ amount }), clearError('amount', 'allocations'))}
                  maxDp={2}
                  padTo={2}
                  prefix="₹"
                  preview={() => null}
                  disabled={disabled}
                  aria-invalid={Boolean(errors['amount'])}
                  className="text-right"
                />
              </Field>
              <Field label={t('banking:entry.mode')} error={fieldError(errors['instrument'])} id={`${baseId}-mode`}>
                <Select
                  id={`${baseId}-mode`}
                  options={modeOptions}
                  value={draft.instrument}
                  disabled={disabled}
                  onValueChange={(v) => (patch({ instrument: v as BankingInstrument }), clearError('instrument', 'cheque.number', 'cheque.date'))}
                  aria-invalid={Boolean(errors['instrument'])}
                />
              </Field>
              {isCheque ? (
                <>
                  <Field label={t('banking:entry.chequeNumber')} error={fieldError(errors['cheque.number'])} id={`${baseId}-chqno`}>
                    <Input
                      id={`${baseId}-chqno`}
                      value={draft.chequeNumber}
                      inputMode="numeric"
                      maxLength={10}
                      autoComplete="off"
                      disabled={disabled}
                      onChange={(e) => (patch({ chequeNumber: e.target.value.replace(/\D/g, '') }), clearError('cheque.number'))}
                      aria-invalid={Boolean(errors['cheque.number'])}
                      className="tabular-nums"
                    />
                  </Field>
                  <Field label={t('banking:entry.chequeDate')} error={fieldError(errors['cheque.date'])} id={`${baseId}-chqdate`}>
                    <Input id={`${baseId}-chqdate`} type="date" value={draft.chequeDate} disabled={disabled} onChange={(e) => (patch({ chequeDate: e.target.value }), clearError('cheque.date'))} aria-invalid={Boolean(errors['cheque.date'])} />
                  </Field>
                  <Field label={t('banking:entry.chequeBank')} id={`${baseId}-chqbank`}>
                    <Input id={`${baseId}-chqbank`} value={draft.chequeBank} maxLength={80} disabled={disabled} onChange={(e) => patch({ chequeBank: e.target.value })} />
                  </Field>
                </>
              ) : null}
              {showReference ? (
                <Field label={t('banking:entry.instrumentReference')} id={`${baseId}-ref`}>
                  <Input id={`${baseId}-ref`} value={draft.instrumentReference} maxLength={40} disabled={disabled} onChange={(e) => patch({ instrumentReference: e.target.value })} />
                </Field>
              ) : null}
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-text">{t('banking:payments.dialog.invoices')}</h3>
                <Button type="button" variant="outline" size="sm" onClick={allocateOldest} disabled={disabled || items.length === 0}>
                  {t('banking:allocation.oldestFirst')}
                </Button>
              </div>
              {items.length === 0 ? (
                <p className="text-sm text-text-muted">{t('banking:payments.dialog.noInvoices')}</p>
              ) : (
                <div className="overflow-hidden rounded-md border border-border">
                  <AllocationGrid items={items} amounts={draft.allocations} onChange={setAllocation} errors={errors} disabled={disabled} idBase={`${baseId}-grid`} onAllocateOldest={allocateOldest} />
                </div>
              )}
              {allocateAll ? (
                <span role="alert" className="text-xs text-danger">
                  {t('banking:payments.dialog.allocateAll')}
                </span>
              ) : null}
              {errors['allocations'] ? (
                <span role="alert" className="text-xs text-danger">
                  {fieldError(errors['allocations'])}
                </span>
              ) : null}
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 max-sm:flex-col-reverse">
          <Button type="button" variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>
            {t('common:actions.cancel')}
          </Button>
          <SaveTip action="draft">
<Button type="button" variant="outline" disabled={busy || loading} onClick={() => void saveDraft()}>
            {t('banking:entry.saveDraft')}
          </Button>
</SaveTip>
          <SaveTip action="submit">
<Button type="button" disabled={busy || loading} onClick={() => void saveAndSubmit()}>
            {t('banking:entry.saveAndSubmit')}
          </Button>
</SaveTip>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
