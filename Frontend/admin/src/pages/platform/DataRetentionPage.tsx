import type { RetentionRun } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { FileText, Landmark, Paperclip, ReceiptText, RefreshCw } from 'lucide-react';
import { useMemo } from 'react';

import { ApiError, getRetentionOverview } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatBytes, formatCount, formatDateTimeIst, formatRelative } from '../../shared/lib/retention-format.js';
import {
  Alert,
  Button,
  DataTable,
  EmptyState,
  PageContainer,
  PageHeader,
  SectionCard,
  Skeleton,
  StatCard,
  StatusChip,
} from '../../shared/ui/index.js';
import type { DataTableProps, StatusChipTone } from '../../shared/ui/index.js';

/** The table's column type, taken from the shared DataTable so this app needs no direct table dependency. */
type RunColumns = DataTableProps<RetentionRun>['columns'];

const REFRESH_MS = 60_000;
const STATUS_TONE: Record<RetentionRun['status'], StatusChipTone> = { ok: 'success', failed: 'danger', running: 'info' };

/**
 * Platform > Data retention (T-4221). Read-only: states the file-retention policy and shows that the
 * daily purge works (last run, files due now, recent runs). Nothing here deletes or starts a run
 * (T-4205 D6). The server gates `GET /platform/retention` on `settings.view`; a 403 shows the
 * no-access state, so the page also fails closed when opened by URL.
 */
export function DataRetentionPage() {
  const { t, i18n } = useAppTranslation(['retention', 'common']);
  const lang = i18n.language;
  const query = useQuery({
    queryKey: ['platform', 'retention'],
    queryFn: ({ signal }) => getRetentionOverview(signal),
    refetchInterval: REFRESH_MS,
    retry: false,
  });
  const data = query.data;

  const columns = useMemo<RunColumns>(
    () => [
      {
        id: 'started',
        header: t('retention:runs.started'),
        meta: { kind: 'date', mobile: 'title' },
        cell: ({ row }) => formatDateTimeIst(row.original.startedAt, lang),
      },
      {
        id: 'trigger',
        header: t('retention:runs.trigger'),
        meta: { mobile: 'subtitle' },
        cell: ({ row }) => t(`retention:trigger.${row.original.trigger}`),
      },
      {
        id: 'status',
        header: t('retention:runs.status'),
        meta: { kind: 'status', mobile: 'detail' },
        cell: ({ row }) => (
          <StatusChip tone={STATUS_TONE[row.original.status]}>{t(`retention:status.${row.original.status}`)}</StatusChip>
        ),
      },
      {
        id: 'statements',
        header: t('retention:runs.statements'),
        meta: { kind: 'number', mobile: 'detail' },
        cell: ({ row }) => formatCount(row.original.statementFiles, lang),
      },
      {
        id: 'receipts',
        header: t('retention:runs.receipts'),
        meta: { kind: 'number', mobile: 'detail' },
        cell: ({ row }) => formatCount(row.original.receiptFiles, lang),
      },
      {
        id: 'attachments',
        header: t('retention:runs.attachments'),
        meta: { kind: 'number', mobile: 'detail' },
        cell: ({ row }) => formatCount(row.original.attachmentFiles, lang),
      },
      {
        id: 'spaceFreed',
        header: t('retention:runs.spaceFreed'),
        meta: { kind: 'number', mobile: 'detail' },
        cell: ({ row }) => formatBytes(row.original.bytesFreed, lang),
      },
      {
        id: 'errors',
        header: t('retention:runs.errors'),
        meta: { kind: 'number', mobile: 'detail' },
        cell: ({ row }) =>
          row.original.errors > 0 ? (
            <span className="font-medium text-danger" title={t('retention:runs.errorsHint')}>
              {formatCount(row.original.errors, lang)}
            </span>
          ) : (
            formatCount(0, lang)
          ),
      },
    ],
    [t, lang],
  );

  const refresh = (
    <Button variant="secondary" size="sm" onClick={() => void query.refetch()} disabled={query.isFetching}>
      <RefreshCw className="h-4 w-4" aria-hidden="true" />
      {t('retention:refresh')}
    </Button>
  );

  const header = <PageHeader title={t('retention:title')} description={t('retention:description')} secondaryActions={refresh} />;

  if (query.isError) {
    const forbidden = query.error instanceof ApiError && query.error.status === 403;
    return (
      <PageContainer width="wide">
        {header}
        {forbidden ? (
          <EmptyState title={t('retention:error.noAccessTitle')} description={t('retention:error.noAccess')} />
        ) : (
          <Alert tone="danger" title={t('retention:error.title')} description={translateApiError(query.error)} />
        )}
        {forbidden ? null : (
          <div>
            <Button variant="secondary" onClick={() => void query.refetch()}>
              {t('retention:error.retry')}
            </Button>
          </div>
        )}
      </PageContainer>
    );
  }

  if (!data) {
    return (
      <PageContainer width="wide">
        {header}
        <div role="status" aria-busy="true" className="flex flex-col gap-4">
          <span className="sr-only">{t('common:state.loading')}</span>
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      </PageContainer>
    );
  }

  const last = data.lastRun;
  const days = data.policy.purgeAfterDays;

  return (
    <PageContainer width="wide">
      {header}

      <SectionCard title={t('retention:policy.title')}>
        <div className="flex flex-col gap-1.5 text-sm text-text">
          <p className="font-medium">{t('retention:policy.books', { years: data.policy.booksRetentionYears })}</p>
          <p>{t('retention:policy.purge', { days })}</p>
          <p className="text-text-muted">{t('retention:policy.records')}</p>
        </div>
      </SectionCard>

      <SectionCard title={t('retention:lastRun.title')}>
        {last === null ? (
          <p className="text-sm text-text-muted">{t('retention:lastRun.none')}</p>
        ) : (
          <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex flex-col gap-1">
              <dt className="text-text-muted">{t('retention:runs.status')}</dt>
              <dd>
                <StatusChip tone={STATUS_TONE[last.status]}>{t(`retention:status.${last.status}`)}</StatusChip>
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-text-muted">{t('retention:lastRun.finished')}</dt>
              <dd className="text-text">
                {last.finishedAt === null ? (
                  t('retention:lastRun.running')
                ) : (
                  <>
                    <span className="font-medium">{formatRelative(last.finishedAt, lang)}</span>
                    <span className="block text-xs text-text-muted">{formatDateTimeIst(last.finishedAt, lang)}</span>
                  </>
                )}
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-text-muted">{t('retention:lastRun.removed')}</dt>
              <dd className="flex flex-col text-text">
                <span>
                  {t('retention:kind.statements')}: {formatCount(last.statementFiles, lang)}
                </span>
                <span>
                  {t('retention:kind.receipts')}: {formatCount(last.receiptFiles, lang)}
                </span>
                <span>
                  {t('retention:kind.attachments')}: {formatCount(last.attachmentFiles, lang)}
                </span>
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-text-muted">{t('retention:lastRun.spaceFreed')}</dt>
              <dd className="text-lg font-semibold tabular-nums text-text">{formatBytes(last.bytesFreed, lang)}</dd>
              <dd className="text-xs text-text-muted">
                {t('retention:lastRun.errors')}: {formatCount(last.errors, lang)}
              </dd>
            </div>
          </dl>
        )}
        <p className="mt-4 border-t border-border pt-3 text-sm text-text-muted">
          {t('retention:lastRun.nextRun')}:{' '}
          <span className="font-medium text-text">
            {data.nextRunAt === null
              ? t('retention:lastRun.notScheduled')
              : `${formatRelative(data.nextRunAt, lang)} (${formatDateTimeIst(data.nextRunAt, lang)})`}
          </span>
        </p>
      </SectionCard>

      <section aria-labelledby="retention-due" className="flex flex-col gap-3">
        <div>
          <h2 id="retention-due" className="text-lg font-semibold text-text">
            {t('retention:due.title')}
          </h2>
          <p className="text-sm text-text-muted">{t('retention:due.description', { days })}</p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard tone="info" label={t('retention:kind.statements')} value={formatCount(data.pending.statementFiles, lang)} icon={Landmark} />
          <StatCard tone="success" label={t('retention:kind.receipts')} value={formatCount(data.pending.receiptFiles, lang)} icon={ReceiptText} />
          <StatCard tone="primary" label={t('retention:kind.attachments')} value={formatCount(data.pending.attachmentFiles, lang)} icon={Paperclip} />
        </div>
      </section>

      <SectionCard title={t('retention:runs.title')} description={t('retention:runs.description')} bodyClassName="p-0">
        <DataTable<RetentionRun>
          tableId="platform-retention-runs"
          columns={columns}
          data={data.recentRuns}
          sort={null}
          onSortChange={() => undefined}
          getRowId={(run) => run.id}
          maxHeight="none"
          emptyState={<EmptyState variant="inline" icon={FileText} title={t('retention:runs.empty')} />}
        />
      </SectionCard>
    </PageContainer>
  );
}
