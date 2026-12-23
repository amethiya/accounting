import { voucherPreview as voucherPreviewSchema } from '@books/shared';
import type { ExpenseDetail, ExpenseIssue } from '@books/shared';
import { useEffect, useState } from 'react';

import { ExpenseIssuesBanner } from '../../../entities/expense/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { enumLabel, stateName, translateApiError, useExpensesTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../../shared/ui/index.js';

export interface PostExpenseDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The saved draft being posted: the dialog shows exactly what was saved. */
  expense: ExpenseDetail;
  /** The server's warnings for what was saved (the save response's, or the expense's own). */
  warnings: readonly ExpenseIssue[];
  /** Does the posting. Resolving closes the dialog; a thrown `REVIEW_SUBMISSION_REQUIRED` switches it to the "submit instead" explanation. */
  onConfirm: () => Promise<void>;
  /** Submits the saved draft for review instead (offered when review is on). Omit where the caller cannot submit. */
  onSubmitInstead?: (() => Promise<void>) | undefined;
}

const isZero = (amount: string): boolean => !/[1-9]/.test(amount);

/**
 * The one confirmation before an expense reaches the books (HANDOFF section 9.4, T-1511 D6): date, vendor, payment (paid
 * from X, or on credit to Y with the due date), number (or "assigned on posting"), taxable amount, each tax, reverse-charge
 * tax, input tax credit, GST added to cost, the total, the voucher lines that will be written, every server warning, and the
 * plain statement that a posted expense cannot be edited, only cancelled and entered again. If the server answers
 * `REVIEW_SUBMISSION_REQUIRED` the dialog explains that review is on and offers Submit.
 */
export function PostExpenseDialog({ open, onOpenChange, expense, warnings, onConfirm, onSubmitInstead }: PostExpenseDialogProps) {
  const { t } = useExpensesTranslation();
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

  const parsed = voucherPreviewSchema.safeParse(expense.voucherPreview);
  const preview = parsed.success ? parsed.data : null;
  const tx = expense.totals;
  const inter = expense.taxRegime === 'inter';
  const halfLabel = t(expense.stateHalfLabel === 'UTGST' ? 'expenses:totals.utgst' : 'expenses:totals.sgst');
  const taxRows: Array<[string, string]> = inter
    ? [[t('expenses:totals.igst'), tx.igstTotal]]
    : [
        [t('expenses:totals.cgst'), tx.cgstTotal],
        [halfLabel, tx.sgstTotal],
      ];
  if (!isZero(tx.cessTotal)) taxRows.push([t('expenses:totals.cess'), tx.cessTotal]);
  const creditRows: Array<[string, string]> = [];
  if (!isZero(tx.rcmTaxTotal)) creditRows.push([t('expenses:totals.rcmTax'), tx.rcmTaxTotal]);
  creditRows.push([t('expenses:totals.itc'), tx.itcTotal], [t('expenses:totals.costTax'), tx.costTaxTotal]);
  const payable = expense.paymentMode === 'payable';
  const vendor = expense.vendor.name ?? t('expenses:view.noVendor');
  const payment = payable
    ? t('expenses:confirmPost.onCredit', { party: vendor, due: expense.dueDate ? formatDate(expense.dueDate) : '—' })
    : t('expenses:confirmPost.paidFromX', { account: expense.paidFrom?.name ?? '—' });

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{reviewOn ? t('expenses:confirmPost.reviewTitle') : t('expenses:confirmPost.title')}</DialogTitle>
          <DialogDescription>{reviewOn ? t('expenses:confirmPost.reviewBody') : t('expenses:confirmPost.warning')}</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-text-muted">{t('expenses:confirmPost.date')}</dt>
          <dd className="font-medium tabular-nums">{formatDate(expense.date)}</dd>
          <dt className="text-text-muted">{t('expenses:confirmPost.vendor')}</dt>
          <dd className="font-medium">{vendor}</dd>
          <dt className="text-text-muted">{t('expenses:confirmPost.payment')}</dt>
          <dd className="font-medium">{payment}</dd>
          {expense.vendorBillNumber ? (
            <>
              <dt className="text-text-muted">{t('expenses:confirmPost.vendorBill')}</dt>
              <dd className="font-medium tabular-nums">
                {expense.vendorBillNumber}
                {expense.vendorBillDate ? ` · ${formatDate(expense.vendorBillDate)}` : ''}
              </dd>
            </>
          ) : null}
          <dt className="text-text-muted">{t('expenses:confirmPost.placeOfSupply')}</dt>
          <dd className="font-medium">
            {stateName(t, expense.placeOfSupply)} ({expense.placeOfSupply})
          </dd>
          <dt className="text-text-muted">{t('expenses:confirmPost.number')}</dt>
          <dd className="font-medium tabular-nums">{expense.number ?? t('expenses:confirmPost.numberOnPosting')}</dd>
          <dt className="text-text-muted">{t('expenses:totals.taxable')}</dt>
          <dd className="text-right font-medium tabular-nums">{formatMoney(tx.taxableTotal)}</dd>
          {taxRows.map(([label, amount]) => (
            <div key={label} className="contents">
              <dt className="text-text-muted">{label}</dt>
              <dd className="text-right font-medium tabular-nums">{formatMoney(amount)}</dd>
            </div>
          ))}
          {isZero(tx.roundOff) ? null : (
            <>
              <dt className="text-text-muted">{t('expenses:totals.roundOff')}</dt>
              <dd className="text-right font-medium tabular-nums">{formatMoney(tx.roundOff)}</dd>
            </>
          )}
          <dt className="font-semibold text-text">{payable ? t('expenses:totals.amountPayable') : t('expenses:totals.totalPaid')}</dt>
          <dd className="text-right font-semibold tabular-nums text-text">{formatMoney(tx.grandTotal)}</dd>
          {creditRows.map(([label, amount]) => (
            <div key={label} className="contents">
              <dt className="text-text-muted">{label}</dt>
              <dd className="text-right tabular-nums">{formatMoney(amount)}</dd>
            </div>
          ))}
        </dl>

        {preview && !reviewOn ? (
          <section aria-label={t('expenses:confirmPost.voucher')} className="flex flex-col gap-1">
            <p className="text-sm font-medium text-text">{t('expenses:confirmPost.voucherTitle', { type: enumLabel(t, 'voucherType', preview.type as never) })}</p>
            <div className="overflow-x-auto rounded-md border border-border bg-surface">
              <table className="w-full border-collapse text-sm">
                <thead className="bg-header text-xs font-semibold text-header-foreground">
                  <tr>
                    <th scope="col" className="px-2 py-1 text-left font-medium">
                      {t('expenses:confirmPost.side')}
                    </th>
                    <th scope="col" className="px-2 py-1 text-left font-medium">
                      {t('expenses:confirmPost.ledger')}
                    </th>
                    <th scope="col" className="px-2 py-1 text-right font-medium">
                      {t('expenses:confirmPost.amount')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {preview.lines.map((line, i) => {
                    const isDebit = !isZero(line.debit);
                    return (
                      <tr key={`${line.ledgerId}-${i}`} className="border-t border-border">
                        <td className="px-2 py-1 text-text-muted">{enumLabel(t, 'drCr', isDebit ? 'dr' : 'cr')}</td>
                        <td className="px-2 py-1">{line.ledgerName}</td>
                        <td className="px-2 py-1 text-right tabular-nums">{formatMoney(isDebit ? line.debit : line.credit)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        <ExpenseIssuesBanner warnings={warnings} />
        {error ? <Alert tone="danger" title={error} /> : null}
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
            {t('common:actions.cancel')}
          </Button>
          {reviewOn ? (
            onSubmitInstead ? (
              <Button type="button" loading={busy} onClick={() => void submit()}>
                {t('expenses:confirmPost.submitInstead')}
              </Button>
            ) : null
          ) : (
            <Button type="button" loading={busy} onClick={() => void post()}>
              {t('expenses:confirmPost.confirm')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
