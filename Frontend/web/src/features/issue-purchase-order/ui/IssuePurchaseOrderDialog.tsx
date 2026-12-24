import type { PurchaseDocumentDetail, PurchaseIssue } from '@books/shared';
import { useEffect, useState } from 'react';

import { PurchaseIssuesBanner } from '../../../entities/purchase-document/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { translateApiError, usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../../shared/ui/index.js';

export interface IssuePurchaseOrderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The saved draft being issued: the dialog shows exactly what was saved. */
  doc: PurchaseDocumentDetail;
  warnings: readonly PurchaseIssue[];
  /** Does the issuing. Resolving closes the dialog; a thrown `REVIEW_SUBMISSION_REQUIRED` switches it to the "submit instead" explanation. */
  onConfirm: () => Promise<void>;
  /** Submits the saved draft for review instead (offered when review is on for purchase orders). */
  onSubmitInstead?: (() => Promise<void>) | undefined;
}

/**
 * The confirmation before a purchase order is numbered (T-1413 D4, HANDOFF section 9.4): supplier, date, number, total and
 * "Issued orders cannot be edited: cancel and re-issue". On `REVIEW_SUBMISSION_REQUIRED` it explains that review is on and
 * offers Submit instead.
 */
export function IssuePurchaseOrderDialog({ open, onOpenChange, doc, warnings, onConfirm, onSubmitInstead }: IssuePurchaseOrderDialogProps) {
  const { t } = usePurchaseTranslation();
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

  const names = {
    item: (id: string) => doc.lines.find((l) => l.item.id === id)?.item.name,
    godown: (id: string) => doc.lines.find((l) => l.godown?.id === id)?.godown?.name,
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{reviewOn ? t('purchase:order.issue.reviewTitle') : t('purchase:order.issue.title')}</DialogTitle>
          <DialogDescription>{reviewOn ? t('purchase:order.issue.reviewBody') : t('purchase:order.issue.warning')}</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-text-muted">{t('purchase:order.issue.supplier')}</dt>
          <dd className="font-medium">{doc.supplierSnapshot.name}</dd>
          <dt className="text-text-muted">{t('purchase:order.issue.date')}</dt>
          <dd className="font-medium tabular-nums">{formatDate(doc.date)}</dd>
          <dt className="text-text-muted">{t('purchase:order.issue.number')}</dt>
          <dd className="font-medium tabular-nums">{doc.number ?? t('purchase:order.issue.numberOnIssue')}</dd>
          <dt className="font-semibold text-text">{t('purchase:totals.grandTotal')}</dt>
          <dd className="font-semibold tabular-nums text-text">{formatMoney(doc.totals.grandTotal)}</dd>
        </dl>
        {warnings.length > 0 && !reviewOn ? <PurchaseIssuesBanner warnings={[...warnings]} names={names} /> : null}
        {error ? <Alert tone="danger" title={error} /> : null}
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
            {t('common:actions.cancel')}
          </Button>
          {reviewOn ? (
            onSubmitInstead ? (
              <Button type="button" loading={busy} onClick={() => void submit()}>
                {t('purchase:order.issue.submitInstead')}
              </Button>
            ) : null
          ) : (
            <Button type="button" loading={busy} onClick={() => void issue()}>
              {t('purchase:order.issue.confirm')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
