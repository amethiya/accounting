import type { PostResult, TxnSelection } from '@books/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { ApiError } from '../../../shared/api/client.js';
import { postStatementTxns, previewStatementPost, statementKeys } from '../../../shared/api/statement.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useInvalidateStatement } from '../../../shared/hooks/useInvalidateStatement.js';
import { enumLabel, translateApiError, useStatementTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatCount } from '../../../shared/lib/format-count.js';
import { newIdempotencyKey } from '../../../shared/lib/idempotency.js';
import { formatMoney } from '../../../shared/lib/money.js';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FadeIn,
  Skeleton,
  toast,
} from '../../../shared/ui/index.js';
import { SKIP_FIX_HREF, isFixable, postBodyOf, previewBodyOf } from '../model/postBody.js';

export interface PostTxnsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selection: TxnSelection;
  count: number;
  /** Called after a successful post, to clear the selection. */
  onPosted: () => void;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-text">{label}</dt>
      <dd className="tabular-nums text-text">{value}</dd>
    </div>
  );
}

/**
 * Two-step "Post to books" (T-0807 D1-D4): preview, then confirm. The confirmation shows what posts
 * (counts and totals by kind, dates, what is skipped and why); the post sends that preview's numbers
 * and `selectionToken` back. A changed selection re-runs the preview and never retries by itself.
 */
export function PostTxnsDialog({ open, onOpenChange, selection, count, onPosted }: PostTxnsDialogProps) {
  const { t } = useStatementTranslation();
  const companyKey = useCompanyKey();
  const invalidate = useInvalidateStatement();
  // One key per dialog: a retry of this dialog's post can never post twice (D4).
  const idempotencyKey = useRef(newIdempotencyKey());
  const [includeFlagged, setIncludeFlagged] = useState(false);
  const [changed, setChanged] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<PostResult | null>(null);

  const body = previewBodyOf(selection, includeFlagged);
  const preview = useQuery({
    queryKey: statementKeys.postPreview(companyKey, body),
    queryFn: () => previewStatementPost(body),
    enabled: open && result === null,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    placeholderData: (previous) => previous,
  });
  const data = preview.data;
  const settled = data !== undefined && !preview.isFetching;

  const mutation = useMutation({
    mutationFn: (p: NonNullable<typeof data>) => postStatementTxns(postBodyOf(selection, includeFlagged, p), idempotencyKey.current),
  });

  async function confirm() {
    if (!data || !settled) return;
    setError(null);
    setChanged(undefined);
    try {
      const posted = await mutation.mutateAsync(data);
      setResult(posted);
      toast({ tone: 'success', title: t('statement:posting.result.toast', { count: posted.posted.count, n: formatCount(posted.posted.count) }) });
    } catch (e) {
      if (e instanceof ApiError && e.reason === 'STATEMENT_SELECTION_CHANGED') {
        // D3: show the new totals and wait for the user. Invalidating re-runs the preview.
        setChanged(typeof e.params?.changed === 'string' ? e.params.changed : null);
      } else {
        setError(e);
      }
    } finally {
      void invalidate();
    }
  }

  const busy = mutation.isPending;
  // The selection is cleared only when the dialog closes: clearing it earlier unmounts the action bar, and this dialog with it.
  function close(next: boolean) {
    if (!next && result) onPosted();
    onOpenChange(next);
  }
  const skippedRows = (data?.skipped.byReason ?? []).filter((r) => r.reason !== 'flagged_excluded');
  const skippedCount = skippedRows.reduce((sum, r) => sum + r.count, 0);

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && close(next)}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {result ? t('statement:posting.result.title') : t('statement:posting.dialog.title', { count, n: formatCount(count) })}
          </DialogTitle>
          {!result ? <DialogDescription>{t('statement:posting.dialog.description')}</DialogDescription> : null}
        </DialogHeader>

        <FadeIn key={result ? 'done' : 'review'} className="flex flex-col gap-4">
          {result ? (
            <div className="flex flex-col gap-3">
              <ul className="flex flex-col gap-1 text-sm tabular-nums text-text">
                {result.posted.payments > 0 ? <li>{t('statement:posting.result.payments', { count: result.posted.payments, n: formatCount(result.posted.payments) })}</li> : null}
                {result.posted.receipts > 0 ? <li>{t('statement:posting.result.receipts', { count: result.posted.receipts, n: formatCount(result.posted.receipts) })}</li> : null}
                {(result.posted.contras ?? 0) > 0 ? (
                  <li>{t('statement:posting.result.contras', { count: result.posted.contras ?? 0, n: formatCount(result.posted.contras ?? 0) })}</li>
                ) : null}
              </ul>
              {/* Payments, receipts and contras number in separate series, so no first-to-last range is shown. */}
              <p className="text-sm text-text-muted">{t('statement:posting.result.numbers')}</p>
              {result.skipped.count > 0 ? (
                <p className="text-sm text-text-muted">{t('statement:posting.result.skipped', { count: result.skipped.count, n: formatCount(result.skipped.count) })}</p>
              ) : null}
            </div>
          ) : (
            <>
              {changed !== undefined ? (
                <Alert
                  tone="warning"
                  title={t('statement:posting.changed.title')}
                  description={
                    <span className="flex flex-col gap-1">
                      {changed ? <span>{enumLabel(t, 'statementPostChange', changed as 'count' | 'totals' | 'rows')}</span> : null}
                      <span>{t('statement:posting.changed.confirmAgain')}</span>
                    </span>
                  }
                />
              ) : null}
              {error ? <Alert tone="danger" title={translateApiError(error)} /> : null}

              {preview.error && !data ? (
                <Alert
                  tone="danger"
                  title={t('statement:posting.dialog.previewFailed')}
                  description={
                    <span className="flex flex-col items-start gap-2">
                      <span>{translateApiError(preview.error)}</span>
                      <Button type="button" size="sm" variant="secondary" onClick={() => void preview.refetch()}>
                        {t('statement:posting.dialog.retry')}
                      </Button>
                    </span>
                  }
                />
              ) : !data ? (
                <div className="flex flex-col gap-2" aria-busy="true" aria-label={t('statement:posting.dialog.loading')}>
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-4 w-1/3" />
                </div>
              ) : (
                <div className={preview.isFetching ? 'flex flex-col gap-4 opacity-70' : 'flex flex-col gap-4'} aria-busy={preview.isFetching}>
                  {data.eligible.count > 0 ? (
                    <section className="flex flex-col gap-2">
                      <h3 className="text-sm font-semibold text-text">{t('statement:posting.preview.heading')}</h3>
                      <dl className="flex flex-col gap-1 rounded-md bg-surface-muted p-3 text-sm">
                        {data.eligible.payments.count > 0 ? (
                          <Row
                            label={t('statement:posting.preview.payments', { count: data.eligible.payments.count, n: formatCount(data.eligible.payments.count) })}
                            value={formatMoney(data.eligible.payments.total)}
                          />
                        ) : null}
                        {data.eligible.receipts.count > 0 ? (
                          <Row
                            label={t('statement:posting.preview.receipts', { count: data.eligible.receipts.count, n: formatCount(data.eligible.receipts.count) })}
                            value={formatMoney(data.eligible.receipts.total)}
                          />
                        ) : null}
                        {data.eligible.contras.count > 0 ? (
                          <Row
                            label={t('statement:posting.preview.contras', { count: data.eligible.contras.count, n: formatCount(data.eligible.contras.count) })}
                            value={formatMoney(data.eligible.contras.total)}
                          />
                        ) : null}
                        <div className="my-1 border-t border-border" />
                        <Row label={t('statement:posting.preview.moneyOut')} value={formatMoney(data.eligible.totalDebit)} />
                        <Row label={t('statement:posting.preview.moneyIn')} value={formatMoney(data.eligible.totalCredit)} />
                        {data.eligible.dateFrom && data.eligible.dateTo ? (
                          <Row
                            label={t('statement:posting.preview.dates')}
                            value={
                              data.eligible.dateFrom === data.eligible.dateTo
                                ? formatDate(data.eligible.dateFrom)
                                : t('statement:posting.preview.dateRange', { from: formatDate(data.eligible.dateFrom), to: formatDate(data.eligible.dateTo) })
                            }
                          />
                        ) : null}
                      </dl>
                      <p className="text-xs text-text-muted">{t('statement:posting.preview.numbering')}</p>
                    </section>
                  ) : (
                    <Alert tone="warning" title={t('statement:posting.preview.nothing')} description={t('statement:posting.preview.nothingBody')} />
                  )}

                  {data.flagged.count > 0 || includeFlagged ? (
                    <Checkbox
                      checked={includeFlagged}
                      onChange={(e) => {
                        setIncludeFlagged(e.target.checked);
                        setChanged(undefined);
                      }}
                      disabled={busy}
                      label={t('statement:posting.flagged.label', { count: data.flagged.count, n: formatCount(data.flagged.count) })}
                      hint={t('statement:posting.flagged.hint')}
                    />
                  ) : null}

                  {skippedRows.length > 0 ? (
                    <section className="flex flex-col gap-2">
                      <h3 className="text-sm font-semibold text-text">
                        {t('statement:posting.skip.heading', { count: skippedCount, n: formatCount(skippedCount) })}
                      </h3>
                      <ul className="flex flex-col gap-2">
                        {skippedRows.map((row) => {
                          const reason = row.reason;
                          return (
                            <li key={row.reason} className="rounded-md border border-border p-2 text-sm">
                              <p className="text-text">
                                <strong className="tabular-nums">{formatCount(row.count)}</strong>{' '}
                                {enumLabel(t, 'statementPostSkipReason', row.reason)}
                              </p>
                              <p className="text-text-muted">{t(`statement:posting.skip.explain.${row.reason}`)}</p>
                              {isFixable(reason) ? (
                                <Link
                                  to={SKIP_FIX_HREF[reason]}
                                  onClick={() => onOpenChange(false)}
                                  className="font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  {t(`statement:posting.skip.fix.${reason}`)}
                                </Link>
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ) : null}
                </div>
              )}
            </>
          )}
        </FadeIn>

        <DialogFooter>
          {result ? (
            <Button type="button" onClick={() => close(false)}>
              {t('statement:posting.dialog.close')}
            </Button>
          ) : (
            <>
              <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
                {t('common:actions.cancel')}
              </Button>
              <Button type="button" onClick={() => void confirm()} loading={busy} disabled={!settled || !data || data.eligible.count === 0}>
                {t('statement:posting.dialog.confirm', { count: data?.eligible.count ?? 0, n: formatCount(data?.eligible.count ?? 0) })}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
