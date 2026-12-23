import type { SalesDocumentDetail, SalesIssue } from '@books/shared';
import { useEffect, useState } from 'react';

import { SalesIssuesBanner } from '../../../entities/sales-document/index.js';
import type { IssueNames } from '../../../entities/sales-document/index.js';
import { ApiError } from '../../../shared/api/client.js';
import type { SalesOrderLikeType } from '../../../shared/api/sales.js';
import { translateApiError, useSalesTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney, formatQuantity } from '../../../shared/lib/money.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../../shared/ui/index.js';

export interface IssueSalesDocumentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  type: SalesOrderLikeType;
  /** The saved draft being issued: the dialog shows exactly what was saved. */
  doc: SalesDocumentDetail;
  /** The server's warnings for what was saved (the save response's, or the document's own). */
  warnings: readonly SalesIssue[];
  /** Does the issuing. Resolving closes the dialog; a thrown `REVIEW_SUBMISSION_REQUIRED` switches it to the "submit instead" explanation. */
  onConfirm: () => Promise<void>;
  /** Submits the saved draft for review instead (offered when review is on). */
  onSubmitInstead?: (() => Promise<void>) | undefined;
}

/**
 * The confirmation before a quotation, order or challan is numbered (T-1312 D4, HANDOFF section 9.4): customer, date,
 * number, total, "Numbered documents cannot be edited - cancel and re-issue", and for a challan the stock lines that
 * leave the godown plus every server warning (`STOCK_GOES_NEGATIVE` included). On `REVIEW_SUBMISSION_REQUIRED` it
 * explains that review is on and offers Submit instead.
 */
export function IssueSalesDocumentDialog({ open, onOpenChange, type, doc, warnings, onConfirm, onSubmitInstead }: IssueSalesDocumentDialogProps) {
  const { t } = useSalesTranslation();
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

  const issue = () =>
    run(onConfirm, (e) => {
      if (e instanceof ApiError && (e.reason === 'REVIEW_SUBMISSION_REQUIRED' || e.code === 'REVIEW_SUBMISSION_REQUIRED')) setReviewOn(true);
      else setError(translateApiError(e));
    });
  const submit = () => run(onSubmitInstead ?? (async () => undefined), (e) => setError(translateApiError(e)));

  const names: IssueNames = {
    item: (id) => doc.lines.find((l) => l.item.id === id)?.item.name,
    godown: (id) => doc.lines.find((l) => l.godown?.id === id)?.godown?.name ?? (doc.godown?.id === id ? doc.godown.name : undefined),
  };
  const stockLines = type === 'delivery_challan' ? doc.lines.filter((l) => l.item.itemType === 'goods' && l.quantity) : [];

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{reviewOn ? t('sales:confirmIssue.reviewTitle') : t(`sales:confirmIssue.title.${type}`)}</DialogTitle>
          <DialogDescription>{reviewOn ? t(`sales:confirmIssue.reviewBody.${type}`) : t('sales:confirmIssue.warning')}</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-text-muted">{t('sales:confirmIssue.customer')}</dt>
          <dd className="font-medium">{doc.customerSnapshot.name}</dd>
          <dt className="text-text-muted">{t('sales:confirmIssue.date')}</dt>
          <dd className="font-medium tabular-nums">{formatDate(doc.date)}</dd>
          <dt className="text-text-muted">{t('sales:confirmIssue.number')}</dt>
          <dd className="font-medium tabular-nums">{doc.number ?? t('sales:confirmIssue.numberOnIssue')}</dd>
          <dt className="font-semibold text-text">{t('sales:totals.grandTotal')}</dt>
          <dd className="font-semibold tabular-nums text-text">{formatMoney(doc.totals.grandTotal)}</dd>
        </dl>

        {stockLines.length > 0 && !reviewOn ? (
          <section aria-label={t('sales:confirmIssue.stockTitle')} className="flex flex-col gap-1">
            <p className="text-sm font-medium text-text">{t('sales:confirmIssue.stockTitle')}</p>
            <p className="text-xs text-text-muted">{t('sales:confirmIssue.stockBody')}</p>
            <div className="overflow-x-auto rounded-md border border-border bg-surface">
              <table className="w-full border-collapse text-sm">
                <thead className="bg-header text-xs font-semibold text-header-foreground">
                  <tr>
                    <th scope="col" className="px-2 py-1 text-left font-medium">
                      {t('sales:confirmIssue.item')}
                    </th>
                    <th scope="col" className="px-2 py-1 text-left font-medium">
                      {t('sales:confirmIssue.godown')}
                    </th>
                    <th scope="col" className="px-2 py-1 text-right font-medium">
                      {t('sales:confirmIssue.quantity')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {stockLines.map((line) => (
                    <tr key={line.id} className="border-t border-border">
                      <td className="px-2 py-1">{line.item.name}</td>
                      <td className="px-2 py-1 text-text-muted">{(line.godown ?? doc.godown)?.name ?? '—'}</td>
                      <td className="px-2 py-1 text-right tabular-nums">
                        {formatQuantity(line.quantity ?? '0')} {line.item.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
                {t('sales:confirmIssue.submitInstead')}
              </Button>
            ) : null
          ) : (
            <Button type="button" loading={busy} onClick={() => void issue()}>
              {t(`sales:confirmIssue.confirm.${type}`)}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
