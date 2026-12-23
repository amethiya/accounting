import type { BookImportView, ImportPurpose, ImportRowKind } from '@books/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';

import { PURPOSE_ICONS } from './BookImportsPage.js';
import { BookImportProgress, BookImportStatusChip, BookImportSteps, IMPORT_PATHS, currentStep, isBookImportBusy, kindName, needsAnswers, useBookImport } from '../../entities/book-import/index.js';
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
  const counts: Array<readonly [ImportRowKind, number]> = !r
    ? []
    : view.purpose === 'documents'
      ? [['invoice', r.invoices ?? 0], ['bill', r.bills ?? 0], ['account', r.accounts], ['item', r.items]]
      : view.purpose === 'shops'
        ? [['shop', r.shopDocuments ?? 0]]
        : [['group', r.groups], ['account', r.accounts], ['item', r.items], ['entry', r.entries]];
  const drafts = (r?.drafts ?? 0) > 0;
  const links: ReadonlyArray<readonly [string, string]> =
    view.purpose === 'documents'
      ? [
          ...((r?.invoices ?? 0) > 0 ? [['/sales/invoices', t('bookImport:done.invoices')] as const] : []),
          ...((r?.bills ?? 0) > 0 ? [['/purchase/bills', t('bookImport:done.bills')] as const] : []),
        ]
      : view.purpose === 'shops'
        ? [
            [`/gst/gstr1?period=${(view.analysis?.lastDate ?? '').slice(0, 7)}&section=b2cs`, t('bookImport:done.gstr1')],
            [IMPORT_PATHS.shops, t('bookImport:done.shops')],
          ]
        : [
            ['/accounting/trial-balance', t('bookImport:done.trialBalance')],
            ['/accounting/vouchers', t('bookImport:done.vouchers')],
          ];
  return (
    <SectionCard
      title={drafts ? t('bookImport:done.draftsTitle') : t(`bookImport:purpose.${view.purpose}.doneTitle`)}
      description={drafts ? t(view.mapping.asDrafts ? 'bookImport:done.draftsNext' : 'bookImport:done.draftsReview') : t(`bookImport:purpose.${view.purpose}.doneNext`)} bodyClassName="flex flex-col gap-4">
      <dl className="grid gap-3 sm:grid-cols-4">
        {counts.map(([kind, n]) => (
          <div key={kind} className="rounded-lg border border-border p-3">
            <dt className="text-sm text-text-muted">{t(`bookImport:kind.${kindName(view.purpose, kind)}`)}</dt>
            <dd className="text-2xl font-semibold tabular-nums text-text">{formatCount(n)}</dd>
          </div>
        ))}
      </dl>
      {r && r.leftOut > 0 ? <Alert tone="warning" title={t('bookImport:done.leftOut', { count: r.leftOut })} /> : null}
      <div className="flex flex-wrap gap-3">
        {links.map(([to, label], i) => (
          <Button key={to} asChild variant={i === 0 ? 'primary' : 'outline'}>
            <Link to={to}>{label}</Link>
          </Button>
        ))}
        <UndoBookImport view={view} />
      </div>
    </SectionCard>
  );
}

function Ended({ purpose, tone, title, body }: { purpose: ImportPurpose; tone: 'info' | 'danger'; title: string; body: string }) {
  const { t } = useBookImportTranslation();
  return (
    <div className="flex flex-col items-start gap-4">
      <Alert tone={tone} title={title} description={body} className="w-full" />
      <Button asChild>
        <Link to={IMPORT_PATHS[purpose]}>{t('bookImport:end.again')}</Link>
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
      return <Ended purpose={view.purpose} tone="danger" title={t('bookImport:end.failedTitle')} body={failureText(view)} />;
    case 'discarded':
      return <Ended purpose={view.purpose} tone="info" title={t('bookImport:end.discardedTitle')} body={t('bookImport:end.discardedBody')} />;
    case 'undone':
      return <Ended purpose={view.purpose} tone="info" title={t('bookImport:end.undoneTitle')} body={t(`bookImport:purpose.${view.purpose}.undoneBody`)} />;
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
          <BookImportSummary purpose={view.purpose} analysis={view.analysis} />
        </>
      ) : (
        <>
          {lastTry}
          <BookImportSummary purpose={view.purpose} analysis={view.analysis} />
          <BookImportRows key={`rows-${view.version}`} view={view} />
          <AnswerBookImport key={view.version} view={view} />
          <ConfirmBookImport key={`confirm-${view.version}`} view={view} />
        </>
      );
  }
}

/** One import of any kind, from the first read to the finished books, or its undo. `purpose` is the area it was opened in. */
export function BookImportPage({ purpose }: { purpose: ImportPurpose }) {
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
        icon={PURPOSE_ICONS[purpose]}
        title={t(`bookImport:purpose.${purpose}.title`)}
        description={view?.files.map((f) => f.name).join(', ') ?? ''}
        breadcrumbs={
          <Link to={IMPORT_PATHS[purpose]} className="text-sm text-primary underline underline-offset-2">
            {t('bookImport:page.back')}
          </Link>
        }
        meta={view ? <BookImportStatusChip status={view.status} /> : null}
        secondaryActions={view ? <DiscardBookImport view={view} /> : null}
      />
      {query.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : !view ? (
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
