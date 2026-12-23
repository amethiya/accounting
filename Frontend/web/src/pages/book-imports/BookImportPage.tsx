import type { BookImportView } from '@books/shared';
import { useQueryClient } from '@tanstack/react-query';
import { FolderInput } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';

import { BookImportProgress, BookImportStatusChip, BookImportSteps, currentStep, isBookImportBusy, needsAnswers, useBookImport } from '../../entities/book-import/index.js';
import { AnswerBookImport } from '../../features/answer-book-import/index.js';
import { ConfirmBookImport, DiscardBookImport, UndoBookImport } from '../../features/finish-book-import/index.js';
import { i18n, useBookImportTranslation } from '../../shared/i18n/index.js';
import { formatCount } from '../../shared/lib/format-count.js';
import { Alert, ApiErrorState, Button, FadeIn, PageHeader, SectionCard, Skeleton } from '../../shared/ui/index.js';
import { BookImportRows, BookImportSummary } from '../../widgets/book-import-preview/index.js';

/** The words for a code the worker stored on the import. */
function failureText(view: BookImportView): string {
  const translate = i18n.t.bind(i18n) as unknown as (key: string, options?: object) => string;
  return translate(`errors:reason.${view.errorCode}`, { ...view.errorParams, defaultValue: i18n.t('errors:client.unknown') });
}

function Done({ view }: { view: BookImportView }) {
  const { t } = useBookImportTranslation();
  const r = view.result;
  const counts = r ? ([['group', r.groups], ['account', r.accounts], ['item', r.items], ['entry', r.entries]] as const) : [];
  return (
    <SectionCard title={t('bookImport:done.title')} description={t('bookImport:done.next')} bodyClassName="flex flex-col gap-4">
      <dl className="grid gap-3 sm:grid-cols-4">
        {counts.map(([kind, n]) => (
          <div key={kind} className="rounded-lg border border-border p-3">
            <dt className="text-sm text-text-muted">{t(`bookImport:kind.${kind}`)}</dt>
            <dd className="text-2xl font-semibold tabular-nums text-text">{formatCount(n)}</dd>
          </div>
        ))}
      </dl>
      {r && r.leftOut > 0 ? <Alert tone="warning" title={t('bookImport:done.leftOut', { count: r.leftOut })} /> : null}
      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link to="/accounting/trial-balance">{t('bookImport:done.trialBalance')}</Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/accounting/vouchers">{t('bookImport:done.vouchers')}</Link>
        </Button>
        <UndoBookImport view={view} />
      </div>
    </SectionCard>
  );
}

function Ended({ tone, title, body }: { tone: 'info' | 'danger'; title: string; body: string }) {
  const { t } = useBookImportTranslation();
  return (
    <div className="flex flex-col items-start gap-4">
      <Alert tone={tone} title={title} description={body} className="w-full" />
      <Button asChild>
        <Link to="/import-books">{t('bookImport:end.again')}</Link>
      </Button>
    </div>
  );
}

function Body({ view }: { view: BookImportView }) {
  const { t } = useBookImportTranslation();
  if (isBookImportBusy(view.status)) return <BookImportProgress view={view} />;
  const row = view.errorParams?.['row'];
  const lastTry = view.errorCode ? (
    <Alert
      tone="danger"
      title={t('bookImport:confirm.failedTitle')}
      description={[failureText(view), row ? t('bookImport:confirm.failedRow', { row }) : ''].filter(Boolean).join(' ')}
    />
  ) : null;
  switch (view.status) {
    case 'failed':
      return <Ended tone="danger" title={t('bookImport:end.failedTitle')} body={failureText(view)} />;
    case 'discarded':
      return <Ended tone="info" title={t('bookImport:end.discardedTitle')} body={t('bookImport:end.discardedBody')} />;
    case 'undone':
      return <Ended tone="info" title={t('bookImport:end.undoneTitle')} body={t('bookImport:end.undoneBody')} />;
    case 'completed':
      return (
        <>
          {lastTry}
          <Done view={view} />
          <BookImportRows view={view} />
        </>
      );
    default:
      if (!view.analysis) return null;
      // Questions first while there are any; afterwards the numbers lead and the choices stay below them.
      return needsAnswers(view.analysis) ? (
        <>
          {lastTry}
          <AnswerBookImport key={view.version} view={view} />
          <BookImportSummary analysis={view.analysis} />
        </>
      ) : (
        <>
          {lastTry}
          <BookImportSummary analysis={view.analysis} />
          <BookImportRows key={`rows-${view.version}`} view={view} />
          <AnswerBookImport key={view.version} view={view} />
          <ConfirmBookImport key={`confirm-${view.version}`} view={view} />
        </>
      );
  }
}

/** `/import-books/:id` (T-2103): one import from the first read to the finished books, or its undo. */
export function BookImportPage() {
  const { t } = useBookImportTranslation();
  const { id = '' } = useParams();
  const query = useBookImport(id);
  const view = query.data;

  // The import changes accounts, items, balances and reports, so everything read before it is stale.
  const queryClient = useQueryClient();
  const status = view?.status;
  const before = useRef(status);
  useEffect(() => {
    const landed = before.current !== undefined && before.current !== status && (status === 'completed' || status === 'undone');
    before.current = status;
    if (landed) void queryClient.invalidateQueries();
  }, [status, queryClient]);

  return (
    <FadeIn className="flex flex-col gap-6">
      <PageHeader
        icon={FolderInput}
        title={t('bookImport:page.title')}
        description={view?.files.map((f) => f.name).join(', ') ?? ''}
        breadcrumbs={
          <Link to="/import-books" className="text-sm text-primary underline underline-offset-2">
            {t('bookImport:page.back')}
          </Link>
        }
        meta={view ? <BookImportStatusChip status={view.status} /> : null}
        secondaryActions={view ? <DiscardBookImport view={view} /> : null}
      />
      {query.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : query.isError || !view ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('bookImport:page.what')} />
      ) : (
        <>
          <BookImportSteps current={currentStep(view.status, view.analysis)} finished={view.status === 'completed'} />
          <Body view={view} />
        </>
      )}
    </FadeIn>
  );
}
