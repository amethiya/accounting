import { PRACTICE_STATEMENT_FILTERS } from '@books/shared';
import type { PracticeStatementUploadRow } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { FileText } from 'lucide-react';
import { useMemo, useState } from 'react';

import { usePracticeStatementUploads } from '../../entities/practice-client/index.js';
import { UploadStatusBadge, uploadFailureText } from '../../entities/statement-upload/index.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { translateApiError, useAppTranslation, useStatementTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../shared/lib/dates.js';
import { formatRelative } from '../../shared/lib/relativeTime.js';
import { ApiErrorState, BREAKPOINTS, Button, DataTable, DropdownMenuItem, EmptyState, SectionCard, tablePages, toast, useMediaQuery } from '../../shared/ui/index.js';

/** What became of a file: its status, and what to do about it when it is not simply read. */
function StatusCell({ row }: { row: PracticeStatementUploadRow }) {
  const { t } = useAppTranslation('clientOverview');
  const { t: statementT } = useStatementTranslation();
  return (
    <span className="flex max-w-[20rem] flex-col items-start gap-0.5">
      <UploadStatusBadge status={row.status} />
      {row.status === 'failed' ? <span className="text-xs text-danger">{uploadFailureText(statementT, row.failureCode)}</span> : null}
      {row.status === 'needs_mapping' ? <span className="text-xs text-text-muted">{t('files.mapping')}</span> : null}
      {row.accountMismatch ? <span className="text-xs font-medium text-danger">{t('files.mismatch')}</span> : null}
    </span>
  );
}

function OpenAction({ busy, opening, onOpen }: { busy: boolean; opening: boolean; onOpen: () => void }) {
  const { t } = useAppTranslation('clientOverview');
  const isDesktop = useMediaQuery(BREAKPOINTS.md);
  if (!isDesktop) {
    return (
      <DropdownMenuItem disabled={busy} onSelect={onOpen}>
        {t('files.open')}
      </DropdownMenuItem>
    );
  }
  return (
    <Button size="sm" variant="outline" className="whitespace-nowrap" disabled={busy} loading={opening} onClick={onOpen}>
      {t('files.open')}
    </Button>
  );
}

/** The statement files of every client the caller may see, newest first, refreshed while any is being read (T-2622). */
export function PracticeStatementList({ firmId }: { firmId: string }) {
  const { t, i18n } = useAppTranslation('clientOverview');
  const { switchToCompany, status: contextStatus } = useActingContext();
  const params = useListQueryParams({ allowedSortKeys: [], filterKeys: ['show'], defaultPageSize: 20 });
  const show = PRACTICE_STATEMENT_FILTERS.find((x) => x === params.filters.show) ?? null;
  const query = usePracticeStatementUploads(firmId, { page: params.page, pageSize: Math.min(params.pageSize, 100), ...(show ? { show } : {}) });
  const [openingId, setOpeningId] = useState<string | null>(null);

  async function open(row: PracticeStatementUploadRow) {
    if (openingId !== null) return;
    setOpeningId(row.id);
    try {
      await switchToCompany(row.company.id, `/statement/uploads?panel=${row.id}`);
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    } finally {
      setOpeningId(null);
    }
  }

  const columns = useMemo<ColumnDef<PracticeStatementUploadRow, unknown>[]>(
    () => [
      {
        id: 'client',
        header: t('col.client'),
        meta: { mobile: 'title' },
        cell: ({ row }) => (
          <span className="flex min-w-0 max-w-[16rem] flex-col">
            <span className="truncate font-medium text-text">{row.original.company.name}</span>
            <span className="truncate text-xs font-normal text-text-muted">{row.original.bankAccountName}</span>
          </span>
        ),
      },
      {
        id: 'file',
        header: t('files.col.file'),
        meta: { mobile: 'subtitle' },
        cell: ({ row }) => (
          <span className="block max-w-[16rem] truncate" title={row.original.filename}>
            {row.original.filename}
          </span>
        ),
      },
      { id: 'status', header: t('files.col.status'), meta: { kind: 'status', mobile: 'detail' }, cell: ({ row }) => <StatusCell row={row.original} /> },
      {
        id: 'period',
        header: t('files.col.period'),
        meta: { mobile: 'detail' },
        cell: ({ row }) => {
          const { periodFrom, periodTo, rowCount, status } = row.original;
          if (status !== 'parsed') return <span className="text-text-subtle">—</span>;
          return (
            <span className="flex flex-col">
              {periodFrom && periodTo ? <span className="whitespace-nowrap tabular-nums">{t('files.period', { from: formatDate(periodFrom), to: formatDate(periodTo) })}</span> : null}
              <span className="text-xs text-text-muted">{t('files.rows', { count: rowCount })}</span>
            </span>
          );
        },
      },
      {
        id: 'uploaded',
        header: t('files.col.uploaded'),
        meta: { mobile: 'detail' },
        cell: ({ row }) => (
          <span className="flex flex-col text-text-muted" title={formatDateTime(row.original.createdAt)}>
            <span>{formatRelative(row.original.createdAt, i18n.language)}</span>
            <span className="text-xs">{row.original.uploadedByName}</span>
          </span>
        ),
      },
    ],
    [t, i18n.language],
  );

  const data = query.data;
  const rows = data?.data ?? [];
  const busy = openingId !== null || contextStatus === 'syncing';

  return (
    <SectionCard
      title={t('files.title')}
      description={t('files.description')}
    >
          <DataTable
            tableId="practice.statements"
            density="compact"
            columns={columns}
            data={rows}
            loading={query.isPending}
            error={
              query.isError && !data ? <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('files.what')} /> : undefined
            }
            filters={{
              fields: [
                {
                  type: 'select',
                  name: 'show',
                  label: t('files.filterLabel'),
                  placeholder: t('files.show.all'),
                  options: PRACTICE_STATEMENT_FILTERS.map((value) => ({ value, label: t(`files.show.${value}`) })),
                },
              ],
              values: params.filters,
              onApply: params.setFilters,
            }}
            pagination={tablePages(data, params)}
            getRowId={(row) => row.id}
            onRowClick={(row) => void open(row)}
            rowActions={(row) => <OpenAction busy={busy} opening={openingId === row.id} onOpen={() => void open(row)} />}
            emptyState={<EmptyState icon={FileText} title={t(show ? 'files.emptyFiltered' : 'files.empty')} />}
          />
    </SectionCard>
  );
}
