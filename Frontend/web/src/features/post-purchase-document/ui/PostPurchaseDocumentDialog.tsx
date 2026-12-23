import { voucherPreview as voucherPreviewSchema } from '@books/shared';
import type { PurchaseDocumentDetail, PurchaseIssue } from '@books/shared';
import { useEffect, useState } from 'react';

import { PurchaseIssuesBanner } from '../../../entities/purchase-document/index.js';
import type { PurchaseIssueNames } from '../../../entities/purchase-document/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { enumLabel, stateName, translateApiError, usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney, formatQuantity } from '../../../shared/lib/money.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../../shared/ui/index.js';

export interface PostPurchaseDocumentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The saved draft being posted: the dialog shows exactly what was saved. */
  doc: PurchaseDocumentDetail;
  /** The document type; defaults to a bill. A debit note shows its original bill and the stock going out (T-1414 D3). */
  type?: 'purchase_bill' | 'debit_note' | undefined;
  /** The server's warnings for what was saved (the save response's, or the document's own). */
  warnings: readonly PurchaseIssue[];
  /** Does the posting. Resolving closes the dialog; a thrown `REVIEW_SUBMISSION_REQUIRED` switches it to the "submit instead" explanation. */
  onConfirm: () => Promise<void>;
  /** Submits the saved draft for review instead (offered when review is on). Omit where the caller cannot submit. */
  onSubmitInstead?: (() => Promise<void>) | undefined;
}

const isZero = (amount: string): boolean => !/[1-9]/.test(amount);

/**
 * The one confirmation before a bill reaches the books (HANDOFF section 9.4, T-1411 D6): supplier, the supplier's bill
 * number and date, books date, number (or "assigned on posting"), taxable amount, each tax, reverse-charge tax, input tax
 * credit, tax added to cost, round-off, the amount payable, the voucher lines that will be written, every server warning,
 * and the plain statement that a posted bill cannot be edited, only cancelled or debited. If the server answers
 * `REVIEW_SUBMISSION_REQUIRED` the dialog explains that review is on and offers Submit.
 */
export function PostPurchaseDocumentDialog({ open, onOpenChange, doc, type = 'purchase_bill', warnings, onConfirm, onSubmitInstead }: PostPurchaseDocumentDialogProps) {
  const { t } = usePurchaseTranslation();
  const debit = type === 'debit_note';
  // A debit note returning goods sends stock out of the godown; adjustments move none.
  const stockOut = debit && doc.kind === 'return' ? doc.lines.filter((l) => l.item.itemType === 'goods' && l.quantity !== null) : [];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewOn, setReviewOn] = useState(false);

  useEffect(() => {
    if (open) {
      setError(null);
      setReviewOn(false);
    }
  }, [open]);

  async function run(action: () => Promise<void>, onError: (e: unknown) => void) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onOpenChange(false);
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  }

  const post = () =>
    run(onConfirm, (e) => {
      if (e instanceof ApiError && (e.reason === 'REVIEW_SUBMISSION_REQUIRED' || e.code === 'REVIEW_SUBMISSION_REQUIRED')) setReviewOn(true);
      else setError(translateApiError(e));
    });
  const submit = () => run(onSubmitInstead ?? (async () => undefined), (e) => setError(translateApiError(e)));

  const parsed = voucherPreviewSchema.safeParse(doc.voucherPreview);
  const preview = parsed.success ? parsed.data : null;
  const tx = doc.totals;
  const igst = doc.taxRegime === 'inter';
  const names: PurchaseIssueNames = {
    item: (id) => doc.lines.find((l) => l.item.id === id)?.item.name,
    godown: (id) => doc.lines.find((l) => l.godown?.id === id)?.godown?.name ?? (doc.godown?.id === id ? doc.godown.name : undefined),
  };
  const halfLabel = t(doc.stateHalfLabel === 'UTGST' ? 'purchase:totals.utgst' : 'purchase:totals.sgst');
  const taxRows: Array<[string, string]> = igst
    ? [[t('purchase:totals.igst'), tx.igstTotal]]
    : [
        [t('purchase:totals.cgst'), tx.cgstTotal],
        [halfLabel, tx.sgstTotal],
      ];
  if (!isZero(tx.cessTotal)) taxRows.push([t('purchase:totals.cess'), tx.cessTotal]);
  const creditRows: Array<[string, string]> = [];
  if (!isZero(tx.rcmTaxTotal)) creditRows.push([debit ? t('purchase:debitNote.totals.rcmTax') : t('purchase:totals.rcmTax'), tx.rcmTaxTotal]);
  creditRows.push(debit ? [t('purchase:debitNote.totals.itc'), tx.itcTotal] : [t('purchase:totals.itc'), tx.itcTotal], debit ? [t('purchase:debitNote.totals.costTax'), tx.costTaxTotal] : [t('purchase:totals.costTax'), tx.costTaxTotal]);

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{reviewOn ? t(debit ? 'purchase:debitNote.post.reviewTitle' : 'purchase:confirmPost.reviewTitle') : t(debit ? 'purchase:debitNote.post.title' : 'purchase:confirmPost.title')}</DialogTitle>
          <DialogDescription>{reviewOn ? t(debit ? 'purchase:debitNote.post.reviewBody' : 'purchase:confirmPost.reviewBody') : t(debit ? 'purchase:debitNote.post.warning' : 'purchase:confirmPost.warning')}</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-text-muted">{t('purchase:confirmPost.supplier')}</dt>
          <dd className="font-medium">{doc.supplierSnapshot.name}</dd>
          {debit ? (
            <>
              <dt className="text-text-muted">{t('purchase:debitNote.field.bill')}</dt>
              <dd className="font-medium tabular-nums">{doc.originalBill?.number ?? '—'}</dd>
            </>
          ) : (
            <>
              <dt className="text-text-muted">{t('purchase:confirmPost.supplierBill')}</dt>
              <dd className="font-medium tabular-nums">
                {doc.supplierBillNumber ?? '—'}
                {doc.supplierBillDate ? ` · ${formatDate(doc.supplierBillDate)}` : ''}
              </dd>
            </>
          )}
          <dt className="text-text-muted">{t('purchase:confirmPost.placeOfSupply')}</dt>
          <dd className="font-medium">
            {stateName(t, doc.placeOfSupply)} ({doc.placeOfSupply})
          </dd>
          <dt className="text-text-muted">{debit ? t('purchase:debitNote.field.date') : t('purchase:confirmPost.date')}</dt>
          <dd className="font-medium tabular-nums">{formatDate(doc.date)}</dd>
          <dt className="text-text-muted">{t('purchase:confirmPost.number')}</dt>
          <dd className="font-medium tabular-nums">{doc.number ?? t('purchase:confirmPost.numberOnPosting')}</dd>
          <dt className="text-text-muted">{t('purchase:totals.taxable')}</dt>
          <dd className="text-right font-medium tabular-nums">{formatMoney(tx.taxableTotal)}</dd>
          {taxRows.map(([label, amount]) => (
            <div key={label} className="contents">
              <dt className="text-text-muted">{label}</dt>
              <dd className="text-right font-medium tabular-nums">{formatMoney(amount)}</dd>
            </div>
          ))}
          {isZero(tx.roundOff) ? null : (
            <>
              <dt className="text-text-muted">{t('purchase:totals.roundOff')}</dt>
              <dd className="text-right font-medium tabular-nums">{formatMoney(tx.roundOff)}</dd>
            </>
          )}
          <dt className="font-semibold text-text">{debit ? t('purchase:debitNote.totals.grandTotal') : t('purchase:totals.grandTotal')}</dt>
          <dd className="text-right font-semibold tabular-nums text-text">{formatMoney(tx.grandTotal)}</dd>
          {creditRows.map(([label, amount]) => (
            <div key={label} className="contents">
              <dt className="text-text-muted">{label}</dt>
              <dd className="text-right tabular-nums">{formatMoney(amount)}</dd>
            </div>
          ))}
        </dl>

        {preview && !reviewOn ? (
          <section aria-label={t('purchase:confirmPost.voucher')} className="flex flex-col gap-1">
            <p className="text-sm font-medium text-text">{t('purchase:confirmPost.voucher')}</p>
            <div className="overflow-x-auto rounded-md border border-border bg-surface">
              <table className="w-full border-collapse text-sm">
                <thead className="bg-header text-xs font-semibold text-header-foreground">
                  <tr>
                    <th scope="col" className="px-2 py-1 text-left font-medium">
                      {t('purchase:confirmPost.side')}
                    </th>
                    <th scope="col" className="px-2 py-1 text-left font-medium">
                      {t('purchase:confirmPost.ledger')}
                    </th>
                    <th scope="col" className="px-2 py-1 text-right font-medium">
                      {t('purchase:confirmPost.amount')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {preview.lines.map((line, i) => {
                    const debit = !isZero(line.debit);
                    return (
                      <tr key={`${line.ledgerId}-${i}`} className="border-t border-border">
                        <td className="px-2 py-1 text-text-muted">{enumLabel(t, 'drCr', debit ? 'dr' : 'cr')}</td>
                        <td className="px-2 py-1">{line.ledgerName}</td>
                        <td className="px-2 py-1 text-right tabular-nums">{formatMoney(debit ? line.debit : line.credit)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {stockOut.length > 0 && !reviewOn ? (
          <section aria-label={t('purchase:debitNote.post.stockOut')} className="flex flex-col gap-1" data-testid="debit-stock-out">
            <p className="text-sm font-medium text-text">{t('purchase:debitNote.post.stockOut')}</p>
            <ul className="flex flex-col gap-0.5 text-sm">
              {stockOut.map((l) => (
                <li key={l.id} className="flex justify-between gap-4">
                  <span>
                    {l.item.name}
                    {l.godown ? <span className="text-text-muted"> · {l.godown.name}</span> : null}
                  </span>
                  <span className="tabular-nums">
                    {formatQuantity(l.quantity ?? '0')} {l.item.unit}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <PurchaseIssuesBanner warnings={warnings} names={names} />
        {error ? <Alert tone="danger" title={error} /> : null}
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
            {t('common:actions.cancel')}
          </Button>
          {reviewOn ? (
            onSubmitInstead ? (
              <Button type="button" loading={busy} onClick={() => void submit()}>
                {t('purchase:confirmPost.submitInstead')}
              </Button>
            ) : null
          ) : (
            <Button type="button" loading={busy} onClick={() => void post()}>
              {debit ? t('purchase:debitNote.post.confirm') : t('purchase:confirmPost.confirm')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
