import { voucherPreview as voucherPreviewSchema } from '@books/shared';
import type { SalesDocumentDetail, SalesIssue } from '@books/shared';
import { useEffect, useState } from 'react';

import { SalesIssuesBanner, useSalesDefaults } from '../../../entities/sales-document/index.js';
import type { IssueNames } from '../../../entities/sales-document/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { enumLabel, stateName, translateApiError, useSalesTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney, formatPercent, formatQuantity } from '../../../shared/lib/money.js';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from '../../../shared/ui/index.js';

export interface PostSalesDocumentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The saved draft being posted: the dialog shows exactly what was saved. */
  doc: SalesDocumentDetail;
  /** The server's warnings for what was saved (the save response's, or the document's own). */
  warnings: readonly SalesIssue[];
  /** Does the posting. Resolving closes the dialog; a thrown `REVIEW_SUBMISSION_REQUIRED` switches it to the "submit instead" explanation. */
  onConfirm: () => Promise<void>;
  /** Submits the saved draft for review instead (offered when review is on). Omit where the caller cannot submit. */
  onSubmitInstead?: (() => Promise<void>) | undefined;
  /** `credit_note` (T-1313 D3) words the dialog for a credit note and lists the stock a return brings back. Defaults to an invoice. */
  docKind?: 'sales_invoice' | 'credit_note' | undefined;
}

const isZero = (amount: string): boolean => !/[1-9]/.test(amount);

/**
 * The one confirmation before an invoice reaches the books (HANDOFF section 9.4, T-1311 D6): customer, place of supply,
 * date, number (or "assigned on posting"), taxable amount, each tax, round-off, grand total, the voucher lines that will
 * be written, every server warning, and the plain statement that a posted invoice cannot be edited, only cancelled or
 * credited. If the server answers `REVIEW_SUBMISSION_REQUIRED` the dialog explains that review is on and offers Submit.
 */
export function PostSalesDocumentDialog({ open, onOpenChange, doc, warnings, onConfirm, onSubmitInstead, docKind = 'sales_invoice' }: PostSalesDocumentDialogProps) {
  const { t } = useSalesTranslation();
  const creditNote = docKind === 'credit_note';
  const inventoryOn = useSalesDefaults().data?.inventoryEnabled === true;
  const stockIn = creditNote && inventoryOn && doc.creditNoteKind === 'return' ? doc.lines.filter((l) => l.item.itemType === 'goods' && l.quantity) : [];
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
  const names: IssueNames = {
    item: (id) => doc.lines.find((l) => l.item.id === id)?.item.name,
    godown: (id) => doc.lines.find((l) => l.godown?.id === id)?.godown?.name ?? (doc.godown?.id === id ? doc.godown.name : undefined),
  };
  const halfLabel = t(doc.stateHalfLabel === 'UTGST' ? 'sales:totals.utgst' : 'sales:totals.sgst');
  const taxRows: Array<[string, string]> = igst
    ? [[t('sales:totals.igst'), tx.igstTotal]]
    : [
        [t('sales:totals.cgst'), tx.cgstTotal],
        [halfLabel, tx.sgstTotal],
      ];
  if (!isZero(tx.cessTotal)) taxRows.push([t('sales:totals.cess'), tx.cessTotal]);

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{reviewOn ? t('sales:confirmPost.reviewTitle') : creditNote ? t('sales:creditNote.confirmPost.title') : t('sales:confirmPost.title')}</DialogTitle>
          <DialogDescription>{reviewOn ? t('sales:confirmPost.reviewBody') : creditNote ? t('sales:creditNote.confirmPost.warning') : t('sales:confirmPost.warning')}</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-text-muted">{t('sales:confirmPost.customer')}</dt>
          <dd className="font-medium">{doc.customerSnapshot.name}</dd>
          <dt className="text-text-muted">{t('sales:confirmPost.placeOfSupply')}</dt>
          <dd className="font-medium">
            {stateName(t, doc.placeOfSupply)} ({doc.placeOfSupply})
          </dd>
          <dt className="text-text-muted">{t('sales:confirmPost.date')}</dt>
          <dd className="font-medium tabular-nums">{formatDate(doc.date)}</dd>
          <dt className="text-text-muted">{t('sales:confirmPost.number')}</dt>
          <dd className="font-medium tabular-nums">{doc.number ?? t('sales:confirmPost.numberOnPosting')}</dd>
          <dt className="text-text-muted">{t('sales:totals.taxable')}</dt>
          <dd className="text-right font-medium tabular-nums">{formatMoney(tx.taxableTotal)}</dd>
          {taxRows.map(([label, amount]) => (
            <div key={label} className="contents">
              <dt className="text-text-muted">{label}</dt>
              <dd className="text-right font-medium tabular-nums">{formatMoney(amount)}</dd>
            </div>
          ))}
          {isZero(tx.roundOff) ? null : (
            <>
              <dt className="text-text-muted">{t('sales:totals.roundOff')}</dt>
              <dd className="text-right font-medium tabular-nums">{formatMoney(tx.roundOff)}</dd>
            </>
          )}
          {doc.tcs ? (
            <>
              <dt className="text-text-muted">{t('sales:totals.tcs', { rate: formatPercent(doc.tcs.rate) })}</dt>
              <dd className="text-right font-medium tabular-nums">{formatMoney(doc.tcs.amount)}</dd>
            </>
          ) : null}
          <dt className="font-semibold text-text">{t('sales:totals.grandTotal')}</dt>
          <dd className="text-right font-semibold tabular-nums text-text">{formatMoney(tx.grandTotal)}</dd>
        </dl>

        {preview && !reviewOn ? (
          <section aria-label={t('sales:confirmPost.voucher')} className="flex flex-col gap-1">
            <p className="text-sm font-medium text-text">{t('sales:confirmPost.voucher')}</p>
            <Table density="compact" maxHeight="none">
              <TableHeader>
                <tr>
                  <TableColumn>
                    {t('sales:confirmPost.side')}
                  </TableColumn>
                  <TableColumn>
                    {t('sales:confirmPost.ledger')}
                  </TableColumn>
                  <TableColumn align="right">
                    {t('sales:confirmPost.amount')}
                  </TableColumn>
                </tr>
              </TableHeader>
              <TableBody>
                {preview.lines.map((line, i) => {
                  const debit = !isZero(line.debit);
                  return (
                    <TableRow key={`${line.ledgerId}-${i}`}>
                      <TableCell className="text-text-muted">{enumLabel(t, 'drCr', debit ? 'dr' : 'cr')}</TableCell>
                      <TableCell>{line.ledgerName}</TableCell>
                      <TableCell kind="money">{formatMoney(debit ? line.debit : line.credit)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </section>
        ) : null}

        {stockIn.length > 0 && !reviewOn ? (
          <section aria-label={t('sales:creditNote.confirmPost.stockIn')} className="flex flex-col gap-1" data-testid="stock-in">
            <p className="text-sm font-medium text-text">{t('sales:creditNote.confirmPost.stockIn')}</p>
            <ul className="text-sm text-text-muted">
              {stockIn.map((l) => (
                <li key={l.id}>
                  {l.item.name}: <span className="tabular-nums">{formatQuantity(l.quantity ?? '0')} {l.item.unit}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <SalesIssuesBanner warnings={warnings} names={names} />
        {error ? <Alert tone="danger" title={error} /> : null}
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
            {t('common:actions.cancel')}
          </Button>
          {reviewOn ? (
            onSubmitInstead ? (
              <Button type="button" loading={busy} onClick={() => void submit()}>
                {t('sales:confirmPost.submitInstead')}
              </Button>
            ) : null
          ) : (
            <Button type="button" loading={busy} onClick={() => void post()}>
              {creditNote ? t('sales:creditNote.confirmPost.confirm') : t('sales:confirmPost.confirm')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
