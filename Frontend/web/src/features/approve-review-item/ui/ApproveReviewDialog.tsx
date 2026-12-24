import { useEffect, useRef, useState } from 'react';

import { translateApiError, useReviewTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../shared/ui/index.js';

export interface ApproveSummary {
  client: string;
  /** The document type already translated ("Journal voucher"). */
  documentType: string;
  /** ISO date. */
  date: string;
  amount: string;
  /** The assigned number when the document already has one; otherwise "Number assigned on approval". */
  number: string | null;
  totalDebit: string | null;
  totalCredit: string | null;
  /** Set when approving gives one of several approvals and is not the last: nothing posts yet. */
  level?: { level: number; total: number; next: string } | null;
}

export interface ApproveReviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  summary: ApproveSummary;
  /** Approves. Resolve to close; throw to keep the dialog open with the translated reason shown inside it. */
  onConfirm: () => Promise<void>;
}

/**
 * The one explicit confirmation before a document posts to a client's books (HANDOFF section 9.4,
 * T-1102 D6): who it posts to, what it is, the Dr/Cr totals. Focus lands on the confirm button, so
 * Enter confirms and Escape cancels.
 */
export function ApproveReviewDialog({ open, onOpenChange, summary, onConfirm }: ApproveReviewDialogProps) {
  const { t } = useReviewTranslation();
  const level = summary.level ?? null;
  const confirmRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onOpenChange(false);
    } catch (e) {
      setError(translateApiError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          confirmRef.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{level ? t('review:approve.levelTitle', { level: level.level, total: level.total }) : t('review:approve.title')}</DialogTitle>
          <DialogDescription>
            {level ? t('review:approve.levelBody', { client: summary.client, next: level.next }) : t('review:approve.postsTo', { client: summary.client })}
          </DialogDescription>
        </DialogHeader>
        {error ? <Alert tone="danger" title={error} /> : null}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-text-muted">{t('review:approve.client')}</dt>
          <dd className="font-medium text-text">{summary.client}</dd>
          <dt className="text-text-muted">{t('review:approve.type')}</dt>
          <dd className="text-text">{summary.documentType}</dd>
          <dt className="text-text-muted">{t('review:approve.date')}</dt>
          <dd className="tabular-nums text-text">{formatDate(summary.date)}</dd>
          <dt className="text-text-muted">{t('review:approve.amount')}</dt>
          <dd className="tabular-nums text-text">{formatMoney(summary.amount)}</dd>
          <dt className="text-text-muted">{t('review:approve.number')}</dt>
          <dd className="text-text">{summary.number ?? t('review:approve.numberOnApproval')}</dd>
          {summary.totalDebit !== null && summary.totalCredit !== null ? (
            <>
              <dt className="text-text-muted">{t('review:approve.totals')}</dt>
              <dd className="tabular-nums text-text">
                {t('review:approve.totalsValue', { debit: formatMoney(summary.totalDebit), credit: formatMoney(summary.totalCredit) })}
              </dd>
            </>
          ) : null}
        </dl>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
            {t('common:actions.cancel')}
          </Button>
          <Button ref={confirmRef} type="button" loading={busy} onClick={() => void confirm()}>
            {level ? t('review:approve.levelConfirm') : t('review:approve.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
