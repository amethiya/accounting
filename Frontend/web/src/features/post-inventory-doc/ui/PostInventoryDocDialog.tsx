import type { StockWarning } from '@books/shared';
import { useEffect, useState } from 'react';

import { StockWarnings } from '../../../entities/inventory-doc/index.js';
import type { WarningNames } from '../../../entities/inventory-doc/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { translateApiError, useInventoryTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../../shared/ui/index.js';

export interface PostSummary {
  /** ISO date of the document. */
  date: string;
  /** Godown names: one for an adjustment's lines or the two of a transfer, in order ("from", "to"). */
  godowns: string[];
  lineCount: number;
  /** Quantity per unit, already formatted; `label` names a direction ("In", "Out") where the document has both. */
  totals: Array<{ unit: string; quantity: string; label?: string | undefined }>;
  warnings: readonly StockWarning[];
  names?: WarningNames | undefined;
}

export interface PostInventoryDocDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  summary: PostSummary;
  /** Does the posting. Resolving closes the dialog; a thrown `REVIEW_SUBMISSION_REQUIRED` switches it to the "submit instead" explanation. */
  onConfirm: () => Promise<void>;
  /** Submits the saved draft for review instead (offered when review is on). Omit where the caller cannot submit. */
  onSubmitInstead?: (() => Promise<void>) | undefined;
}

/**
 * The one confirmation before a stock document reaches the stock ledger (HANDOFF section 9.4, T-1208 D4):
 * date, godown(s), line count, total quantity per unit, the server's warnings, and the plain statement that a posted
 * document cannot be edited, only voided. If the server answers `REVIEW_SUBMISSION_REQUIRED` the dialog explains that
 * review is on and offers Submit instead.
 */
export function PostInventoryDocDialog({ open, onOpenChange, summary, onConfirm, onSubmitInstead }: PostInventoryDocDialogProps) {
  const { t } = useInventoryTranslation();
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

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{reviewOn ? t('inventory:docs.post.reviewTitle') : t('inventory:docs.post.title')}</DialogTitle>
          <DialogDescription>{reviewOn ? t('inventory:docs.post.reviewBody') : t('inventory:docs.post.warning')}</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-text-muted">{t('inventory:docs.post.date')}</dt>
          <dd className="font-medium tabular-nums">{formatDate(summary.date)}</dd>
          <dt className="text-text-muted">{t('inventory:docs.post.godowns', { count: summary.godowns.length })}</dt>
          <dd className="font-medium">{summary.godowns.length > 1 ? summary.godowns.join(' → ') : (summary.godowns[0] ?? '—')}</dd>
          <dt className="text-text-muted">{t('inventory:docs.post.lines')}</dt>
          <dd className="font-medium tabular-nums">{summary.lineCount}</dd>
          <dt className="text-text-muted">{t('inventory:docs.post.quantity')}</dt>
          <dd className="font-medium tabular-nums">
            {summary.totals.map((x) => `${x.label ? `${x.label}: ` : ''}${x.quantity} ${x.unit}`).join(', ') || '—'}
          </dd>
        </dl>
        <StockWarnings warnings={summary.warnings} names={summary.names} />
        {error ? <Alert tone="danger" title={error} /> : null}
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
            {t('common:actions.cancel')}
          </Button>
          {reviewOn ? (
            onSubmitInstead ? (
              <Button type="button" loading={busy} onClick={() => void submit()}>
                {t('inventory:docs.post.submitInstead')}
              </Button>
            ) : null
          ) : (
            <Button type="button" loading={busy} onClick={() => void post()}>
              {t('inventory:docs.post.confirm')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
