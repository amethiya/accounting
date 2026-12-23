import type { QueueItemView } from '@books/shared';
import { CheckCircle2, CircleAlert, CircleDashed, RotateCw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { reviewIssueText } from '../../../entities/review-item/index.js';
import { enumLabel, translateApiError, useReviewTranslation } from '../../../shared/i18n/index.js';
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '../../../shared/ui/index.js';
import { summariseSelection, useBulkApprove } from '../model/useBulkApprove.js';
import type { DocumentOutcome } from '../model/useBulkApprove.js';

export interface BulkApproveFlowProps {
  /** The selected rows. The caller has already limited them to clean documents the caller may approve. */
  rows: readonly QueueItemView[];
  /** Closes the flow (confirmation cancelled, or the results dismissed). */
  onClose: () => void;
  /** Rows that were approved, as each chunk answers, so the inbox can fade them out. */
  onApproved: (ids: string[]) => void;
}

/**
 * Bulk approve (T-1102 D8): a confirmation with the count, the clients and the exact total, then a
 * progress bar over the per-company requests, then a result for every document with its number or
 * its translated reason. A chunk whose answer never arrived can be retried with its original key.
 */
export function BulkApproveFlow({ rows, onClose, onApproved }: BulkApproveFlowProps) {
  const { t } = useReviewTranslation();
  const run = useBulkApprove(onApproved);
  const summary = useMemo(() => summariseSelection(rows), [rows]);
  const [phase, setPhase] = useState<'confirm' | 'run'>('confirm');
  const confirmRef = useRef<HTMLButtonElement>(null);
  const finished = phase === 'run' && !run.running;
  const total = run.chunks.length;

  // The results Sheet stays until dismissed; the inbox keeps working underneath only after that.
  useEffect(() => {
    if (phase === 'confirm') confirmRef.current?.focus();
  }, [phase]);

  const counts = useMemo(() => {
    let approved = 0;
    let problems = 0;
    for (const d of run.documents) {
      if (d.outcome.kind === 'approved') approved += 1;
      else if (d.outcome.kind !== 'waiting') problems += 1;
    }
    return { approved, problems };
  }, [run.documents]);

  function outcomeText(outcome: DocumentOutcome): string {
    switch (outcome.kind) {
      case 'approved':
        if (outcome.awaitingNext) return t('review:bulk.result.awaitingNext');
        return outcome.number ? t('review:bulk.result.posted', { number: outcome.number }) : t('review:bulk.result.approved');
      case 'failed':
      case 'skipped':
        return reviewIssueText(outcome.reason, outcome.params);
      case 'rejected':
        return translateApiError(outcome.error);
      case 'notSent':
        return t('review:bulk.result.notSent');
      case 'waiting':
        return t('review:bulk.result.waiting');
    }
  }

  if (phase === 'confirm') {
    return (
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            confirmRef.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {summary.clients.length === 1
                ? t('review:bulk.confirm.titleOne', { count: summary.count, client: summary.clients[0]?.name ?? '', amount: formatMoney(summary.totalAmount) })
                : t('review:bulk.confirm.title', { count: summary.count, clients: summary.clients.length, amount: formatMoney(summary.totalAmount) })}
            </DialogTitle>
            <DialogDescription>{t('review:bulk.confirm.body')}</DialogDescription>
          </DialogHeader>
          <ul className="max-h-56 divide-y divide-border overflow-y-auto rounded-md border border-border" aria-label={t('review:bulk.confirm.perClient')}>
            {summary.clients.map((client) => (
              <li key={client.id} className="flex items-center justify-between gap-3 px-3 py-1.5 text-sm">
                <span className="truncate text-text">{client.name}</span>
                <span className="shrink-0 tabular-nums text-text-muted">{t('review:bulk.confirm.documents', { count: client.count })}</span>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>
              {t('common:actions.cancel')}
            </Button>
            <Button
              ref={confirmRef}
              type="button"
              onClick={() => {
                setPhase('run');
                run.start(rows);
              }}
            >
              {t('review:bulk.confirm.confirm', { count: summary.count })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Sheet open onOpenChange={(open) => !open && !run.running && onClose()}>
      <SheetContent aria-busy={run.running} className="md:w-[40rem] lg:w-[44rem]">
        <SheetHeader>
          <SheetTitle>{run.running ? t('review:bulk.progress.title') : t('review:bulk.result.title')}</SheetTitle>
          <SheetDescription>
            {run.running
              ? t('review:bulk.progress.body', { done: run.doneCount, total })
              : t('review:bulk.result.summary', { approved: counts.approved, problems: counts.problems })}
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
          <div
            role="progressbar"
            aria-label={t('review:bulk.progress.label')}
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={run.doneCount}
            className="h-2 w-full overflow-hidden rounded-full bg-surface-muted"
          >
            <div className="h-full rounded-full bg-primary transition-[width] duration-base ease-enter" style={{ width: `${total ? (run.doneCount / total) * 100 : 0}%` }} />
          </div>
          {finished && run.hasUnsent ? <Alert tone="warning" title={t('review:bulk.result.unsent')} /> : null}
          <ul className="flex flex-col divide-y divide-border rounded-md border border-border" aria-label={t('review:bulk.result.label')}>
            {run.documents.map(({ row, outcome }) => (
              <li key={row.id} className="flex items-start gap-2 px-3 py-2 text-sm" data-outcome={outcome.kind}>
                <span className="mt-0.5 shrink-0">
                  {outcome.kind === 'approved' ? (
                    <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-success" />
                  ) : outcome.kind === 'waiting' ? (
                    <CircleDashed aria-hidden="true" className="h-4 w-4 text-text-subtle" />
                  ) : (
                    <CircleAlert aria-hidden="true" className="h-4 w-4 text-warning" />
                  )}
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-text">
                    {row.company.name}
                    <span className="text-text-muted">
                      {' · '}
                      {enumLabel(t, 'reviewDocumentType', row.documentType as never)}
                      {' · '}
                      {formatDate(row.documentDate)}
                      {' · '}
                    </span>
                    <span className="tabular-nums">{formatMoney(row.amount)}</span>
                  </span>
                  <span className={outcome.kind === 'approved' ? 'text-success' : outcome.kind === 'waiting' ? 'text-text-muted' : 'text-warning'}>
                    <span className="sr-only">{t(`review:bulk.result.outcome.${outcome.kind}`)}: </span>
                    {outcomeText(outcome)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <SheetFooter>
          {finished && run.hasUnsent ? (
            <Button type="button" variant="outline" onClick={() => void run.retry()}>
              <RotateCw aria-hidden="true" className="h-4 w-4" />
              {t('review:bulk.result.retry')}
            </Button>
          ) : null}
          <Button type="button" disabled={run.running} onClick={onClose}>
            {t('review:bulk.result.done')}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
