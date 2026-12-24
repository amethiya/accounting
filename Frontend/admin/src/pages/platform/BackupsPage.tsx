import type { BackupFile, BackupOverview } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DatabaseBackup, RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';

import { checkBackup, getBackups, startBackup } from '../../shared/api/backups.js';
import { ApiError } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatBytes, formatDateTimeIst, formatRelative } from '../../shared/lib/retention-format.js';
import { Alert, Button, ConfirmDialog, DataTable, DescriptionList, EmptyState, PageContainer, PageHeader, SectionCard, Skeleton, StatusChip, toast } from '../../shared/ui/index.js';
import type { DataTableProps } from '../../shared/ui/index.js';

const KEY = ['platform', 'backups'];
/** Often while something runs, so the page shows the end of it; otherwise now and then. */
const BUSY_REFRESH_MS = 2_000;
const REFRESH_MS = 60_000;
const STALE_AFTER_MS = 48 * 3600_000;

const isBusy = (data: BackupOverview | undefined): boolean => data !== undefined && (data.running || data.backups.some((b) => b.checking));

/**
 * Platform > Backups (T-6001): whether nightly backups are on and working, the files on the server, "Back up now" and a check
 * of any file. Turning backups on and restoring stay on the server: the key must not live in the app, and a restore needs an
 * empty database.
 */
export function BackupsPage() {
  const { t, i18n } = useAppTranslation(['backups', 'common']);
  const lang = i18n.language;
  const mayRun = usePermission('settings.edit');
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const query = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => getBackups(signal),
    refetchInterval: ({ state }) => (isBusy(state.data) ? BUSY_REFRESH_MS : REFRESH_MS),
    retry: false,
  });
  const answered = {
    onSuccess: (data: BackupOverview) => queryClient.setQueryData(KEY, data),
    onError: (error: unknown) => toast({ tone: 'danger', title: translateApiError(error) }),
  };
  const start = useMutation({ mutationFn: startBackup, ...answered });
  const check = useMutation({ mutationFn: checkBackup, ...answered });
  const { mutate: runCheck } = check;

  const columns = useMemo<DataTableProps<BackupFile>['columns']>(
    () => [
      { id: 'madeAt', header: t('backups:list.madeAt'), meta: { kind: 'date', mobile: 'title' }, cell: ({ row }) => formatDateTimeIst(row.original.madeAt, lang) },
      { id: 'size', header: t('backups:list.size'), meta: { kind: 'number', mobile: 'detail' }, cell: ({ row }) => formatBytes(row.original.bytes, lang) },
      {
        id: 'check',
        header: t('backups:list.checkState'),
        meta: { kind: 'status', mobile: 'detail' },
        cell: ({ row: { original: b } }) => {
          if (b.checking) return <StatusChip tone="info">{t('backups:list.checking')}</StatusChip>;
          if (!b.lastCheck) return <span className="text-text-muted">{t('backups:list.never')}</span>;
          return (
            <span className="flex flex-col items-start gap-1">
              <StatusChip tone={b.lastCheck.problem ? 'danger' : 'success'}>{t(b.lastCheck.problem ? 'backups:list.bad' : 'backups:list.good')}</StatusChip>
              <span className="text-xs text-text-muted">{b.lastCheck.problem ? t(`backups:problem.${b.lastCheck.problem}`) : formatRelative(b.lastCheck.at, lang)}</span>
            </span>
          );
        },
      },
      ...(mayRun
        ? [
            {
              id: 'actions',
              header: '',
              meta: { mobile: 'detail' as const },
              cell: ({ row: { original: b } }: { row: { original: BackupFile } }) => (
                <Button variant="secondary" size="sm" disabled={b.checking} onClick={() => runCheck(b.name)}>
                  {t('backups:list.check')}
                </Button>
              ),
            },
          ]
        : []),
    ],
    [t, lang, mayRun, runCheck],
  );

  const data = query.data;
  const refresh = (
    <Button variant="secondary" size="sm" onClick={() => void query.refetch()} disabled={query.isFetching}>
      <RefreshCw className="h-4 w-4" aria-hidden="true" />
      {t('backups:refresh')}
    </Button>
  );
  const header = (
    <PageHeader
      title={t('backups:title')}
      description={t('backups:description')}
      secondaryActions={refresh}
      primaryAction={
        data?.on && mayRun ? (
          <Button size="sm" onClick={() => setAsking(true)} loading={data.running || start.isPending}>
            {data.running ? t('backups:status.running') : t('backups:now')}
          </Button>
        ) : undefined
      }
    />
  );

  if (query.isError && !data) {
    const forbidden = query.error instanceof ApiError && query.error.status === 403;
    return (
      <PageContainer width="wide">
        {header}
        {forbidden ? (
          <EmptyState title={t('backups:error.noAccessTitle')} description={t('backups:error.noAccess')} />
        ) : (
          <Alert tone="danger" title={t('backups:error.title')} description={translateApiError(query.error)} />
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
        </div>
      </PageContainer>
    );
  }

  const restore = (
    <SectionCard title={t('backups:restore.title')}>
      <p className="text-sm text-text">{t('backups:restore.body')}</p>
    </SectionCard>
  );

  if (!data.on) {
    return (
      <PageContainer width="wide">
        {header}
        <Alert tone="warning" title={t('backups:off.title')} description={t('backups:off.body')} />
        <SectionCard title={t('backups:off.stepsTitle')}>
          <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm text-text">
            <li>{t('backups:off.step1')}</li>
            <li>{t('backups:off.step2')}</li>
            <li>{t('backups:off.step3')}</li>
            <li>{t('backups:off.step4')}</li>
          </ol>
        </SectionCard>
        {restore}
      </PageContainer>
    );
  }

  const last = data.lastRun;
  const newest = data.backups[0];
  const stale = !data.running && !data.folderProblem && (!newest || Date.now() - new Date(newest.madeAt).getTime() > STALE_AFTER_MS);

  return (
    <PageContainer width="wide">
      {header}
      {data.folderProblem ? <Alert tone="danger" title={t('backups:folderProblem.title')} description={t('backups:folderProblem.body')} /> : null}
      {stale ? <Alert tone="warning" title={t('backups:stale.title')} description={t('backups:stale.body')} /> : null}

      <SectionCard title={t('backups:status.title')}>
        {last === null ? (
          <p className="text-sm text-text-muted">{t(data.running ? 'backups:status.running' : 'backups:status.none')}</p>
        ) : (
          <DescriptionList
            items={[
              {
                label: t('backups:status.result'),
                value:
                  data.running || last.finishedAt === null ? (
                    <StatusChip tone="info">{t('backups:status.running')}</StatusChip>
                  ) : last.problem ? (
                    <span className="flex flex-col items-start gap-1">
                      <StatusChip tone="danger">{t('backups:status.failed')}</StatusChip>
                      <span>{t(`backups:problem.${last.problem}`)}</span>
                    </span>
                  ) : (
                    <StatusChip tone="success">{t('backups:status.ok')}</StatusChip>
                  ),
              },
              { label: t('backups:status.finished'), value: last.finishedAt === null || data.running ? '–' : `${formatRelative(last.finishedAt, lang)} (${formatDateTimeIst(last.finishedAt, lang)})` },
              { label: t('backups:status.startedBy'), value: t(`backups:status.by_${last.startedBy}`) },
            ]}
          />
        )}
        <p className="mt-4 border-t border-border pt-3 text-sm text-text-muted">
          {t('backups:status.next')}:{' '}
          <span className="font-medium text-text">{data.nextRunAt === null ? t('backups:status.notScheduled') : `${formatRelative(data.nextRunAt, lang)} (${formatDateTimeIst(data.nextRunAt, lang)})`}</span>
          {' · '}
          {t('backups:status.keep', { keep: data.keep })}
        </p>
      </SectionCard>

      <SectionCard title={t('backups:list.title')} description={t('backups:list.description')} bodyClassName="p-0">
        <DataTable<BackupFile>
          tableId="platform-backups"
          columns={columns}
          data={data.backups}
          getRowId={(b) => b.name}
          maxHeight="none"
          emptyState={<EmptyState variant="inline" icon={DatabaseBackup} title={t('backups:list.empty')} />}
        />
      </SectionCard>
      {restore}

      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t('backups:nowConfirm')}
        description={t('backups:nowBody', { keep: data.keep })}
        confirmLabel={t('backups:now')}
        onConfirm={async () => {
          await start.mutateAsync().then(
            () => toast({ tone: 'success', title: t('backups:started') }),
            () => undefined,
          );
          setAsking(false);
        }}
      />
    </PageContainer>
  );
}
